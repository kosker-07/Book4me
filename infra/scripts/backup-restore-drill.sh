#!/usr/bin/env bash
# Backup → restore drill (Technical Specification §7, §8 acceptance criterion 5).
# Dumps SOURCE_URL with pg_dump (custom format), restores it into a NEW empty database RESTORE_DB on the
# same server, then compares row counts of every public table and checksums of the critical tables.
# Exit code 0 only when the restored copy is identical.
#   SOURCE_URL=postgres://user:pass@host:5432/bed4book ADMIN_URL=postgres://user:pass@host:5432/postgres \
#   RESTORE_DB=bed4book_restore_drill infra/scripts/backup-restore-drill.sh
set -euo pipefail
: "${SOURCE_URL:?SOURCE_URL is required}" "${ADMIN_URL:?ADMIN_URL is required}" "${RESTORE_DB:?RESTORE_DB is required}"
[[ "$RESTORE_DB" =~ ^[a-z0-9_]+$ ]] || { echo "RESTORE_DB must be [a-z0-9_]+"; exit 2; }
# The drill must never restore over the database it dumped (PRODUCTION_READINESS §9.2).
SOURCE_DB="${SOURCE_URL%%\?*}"; SOURCE_DB="${SOURCE_DB##*/}"
[[ "$RESTORE_DB" != "$SOURCE_DB" ]] || { echo "RESTORE_DB ($RESTORE_DB) must differ from the source database"; exit 3; }
DUMP="$(mktemp -d)/bed4book.dump"
# Same server as ADMIN_URL, database name replaced (query string such as ?host=... is preserved).
ADMIN_BASE="${ADMIN_URL%%\?*}"; ADMIN_QUERY=""; [[ "$ADMIN_URL" == *\?* ]] && ADMIN_QUERY="?${ADMIN_URL#*\?}"
RESTORE_URL="${ADMIN_BASE%/*}/${RESTORE_DB}${ADMIN_QUERY}"

# In CI, run the PostgreSQL 16 client binaries in the PostgreSQL 16 service container.
# On a developer machine, require the explicit PostgreSQL 16 client installation.
# PG16_CONTAINER may be given by the workflow (${{ job.services.postgres.id }}): on a shared self-hosted Docker host
# several jobs run their own postgres:16 container, so "the first one docker ps finds" can be another job's.
# Inside the container the server listens on 5432, whatever host port the job mapped, so URLs passed to the
# containerised pg_dump/pg_restore are rewritten to localhost:5432.
PG16_CONTAINER="${PG16_CONTAINER:-}"
in_container_url() { sed -E 's#@[^/@]+/#@localhost:5432/#' <<<"$1"; }
if [[ "${CI:-}" == "true" ]]; then
  [[ -n "$PG16_CONTAINER" ]] || PG16_CONTAINER="$(docker ps --filter 'ancestor=postgres:16' --format '{{.ID}}' | head -n 1)"
  [[ -n "$PG16_CONTAINER" ]] || { echo "PostgreSQL 16 service container not found"; exit 2; }
  pg16() { docker exec -i "$PG16_CONTAINER" "$@"; }
  PG16_SOURCE_URL="$(in_container_url "$SOURCE_URL")"; PG16_RESTORE_URL="$(in_container_url "$RESTORE_URL")"
else
  [[ -x /usr/lib/postgresql/16/bin/pg_dump && -x /usr/lib/postgresql/16/bin/pg_restore ]] || {
    echo "PostgreSQL 16 client tools are required at /usr/lib/postgresql/16/bin"; exit 2;
  }
  pg16() { /usr/lib/postgresql/16/bin/"$1" "${@:2}"; }
  PG16_SOURCE_URL="$SOURCE_URL"; PG16_RESTORE_URL="$RESTORE_URL"
fi
echo "pg_dump --version: $(pg16 pg_dump --version)"
echo "pg_restore --version: $(pg16 pg_restore --version)"
SERVER_VERSION="$(psql "$SOURCE_URL" -v ON_ERROR_STOP=1 -Atqc 'SHOW server_version')"
echo "server version: $SERVER_VERSION"
pg16 pg_dump --format=custom --no-owner "$PG16_SOURCE_URL" > "$DUMP"
echo "dump written: $(du -h "$DUMP" | cut -f1) sha256=$(sha256sum "$DUMP" | cut -d' ' -f1)"

# Optional archive (PRODUCTION_READINESS §3.2): keep the dump, its sha256 sidecar and a JSON record.
BACKUP_ARCHIVE_DIR="${BACKUP_ARCHIVE_DIR:-}"
if [[ -n "$BACKUP_ARCHIVE_DIR" ]]; then
  mkdir -p "$BACKUP_ARCHIVE_DIR"
  BACKUP_TIMESTAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  ARCHIVE_DUMP="$BACKUP_ARCHIVE_DIR/bed4book-$(date -u +%Y%m%dT%H%M%SZ).dump"
  install -m 600 "$DUMP" "$ARCHIVE_DUMP"
fi
record_archive() {
  [[ -n "$BACKUP_ARCHIVE_DIR" ]] || return 0
  local result="$1" script_dir
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  if command -v node >/dev/null 2>&1; then
    node "$script_dir/backup-metadata.mjs" record "$BACKUP_ARCHIVE_DIR" "$ARCHIVE_DUMP" \
      --timestamp "$BACKUP_TIMESTAMP" --server-version "$SERVER_VERSION" --result "$result" \
      || echo "WARN: backup metadata record failed"
    node "$script_dir/backup-metadata.mjs" prune "$BACKUP_ARCHIVE_DIR" --keep "${BACKUP_RETENTION_DAYS:-30}" \
      || echo "WARN: backup retention prune failed"
  else
    sha256sum "$ARCHIVE_DUMP" > "$ARCHIVE_DUMP.sha256" || echo "WARN: sha256 sidecar failed"
  fi
}

psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS ${RESTORE_DB}" -c "CREATE DATABASE ${RESTORE_DB}"
pg16 pg_restore --no-owner --exit-on-error --dbname="$PG16_RESTORE_URL" < "$DUMP"

fingerprint() {
  psql "$1" -v ON_ERROR_STOP=1 -At <<'SQL'
SELECT string_agg(t || '=' || n, ' ' ORDER BY t) FROM (
  SELECT table_name AS t,
         (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]::text AS n
    FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') x;
SELECT 'bookings:' || md5(coalesce(string_agg(id::text || status || total::text, ',' ORDER BY id), '')) FROM bookings;
SELECT 'inventory:' || md5(coalesce(string_agg(id::text || allotment || '/' || reserved || '/' || price::text, ',' ORDER BY id), '')) FROM inventory_daily;
SELECT 'nights:' || md5(coalesce(string_agg(booking_id::text || stay_date || sell_price::text, ',' ORDER BY booking_id, stay_date), '')) FROM booking_nights;
SELECT 'users:' || md5(coalesce(string_agg(id::text || email || role || coalesce(agency_id::text, '-'), ',' ORDER BY id), '')) FROM users;
SELECT 'booking_no_seq:' || last_value FROM booking_no_seq;
SQL
}
# Self-test hook: DRILL_TAMPER_SQL is executed on the restored copy to prove the comparison detects differences.
if [[ -n "${DRILL_TAMPER_SQL:-}" ]]; then psql "$RESTORE_URL" -v ON_ERROR_STOP=1 -qc "$DRILL_TAMPER_SQL"; fi
SRC="$(fingerprint "$SOURCE_URL")"; DST="$(fingerprint "$RESTORE_URL")"
echo "source : $SRC" | tr '\n' ' '; echo
echo "restore: $DST" | tr '\n' ' '; echo
RESULT=failed
if [[ "$SRC" == "$DST" ]]; then
  RESULT=passed; echo "RESTORE DRILL PASSED"
else
  echo "RESTORE DRILL FAILED: restored copy differs"
fi
record_archive "$RESULT"
[[ "$RESULT" == passed ]] || exit 1
