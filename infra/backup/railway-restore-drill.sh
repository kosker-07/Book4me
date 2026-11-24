#!/usr/bin/env bash
# GL2b (task #474) — weekly restore drill that runs INSIDE Railway as a cron service.
# Staging Postgres has no TCP proxy and must not get one, so the drill connects over the private
# network from a Railway service and restores into a throwaway database on the same server.
#
#   SOURCE_URL=...  ADMIN_URL=...  infra/backup/railway-restore-drill.sh
#
# Order: free-disk check (abort below 2.2x the source size) -> dump the source -> drop and recreate
# ONLY the restore database -> load the dump -> compare table fingerprints -> write metadata -> prune.
# Exit 0 only when the restored copy is identical to the source.
#
# Env:
#   SOURCE_URL        connection string of the database to dump (private network)
#   ADMIN_URL         connection string of a maintenance database (e.g. .../postgres)
#   RESTORE_DB        must stay bed4book_restore_weekly (the only allowed target)
#   STATE_DIR         persistent volume for metadata and per-run logs (default /data/restore-drill)
#   DRY_RUN=1         validate configuration and print the plan, touch no database
#   DRILL_TAMPER_SQL  self-test: run this SQL on the restored copy and expect a mismatch
#   BACKUP_ARCHIVE_DIR  optional dump archive; retention 30 daily + 12 monthly
set -euo pipefail

: "${SOURCE_URL:?SOURCE_URL is required}" "${ADMIN_URL:?ADMIN_URL is required}"
ALLOWED_TARGET="bed4book_restore_weekly"
REQUESTED_TARGET="${RESTORE_DB:-}"
RESTORE_DB=bed4book_restore_weekly
[[ -z "$REQUESTED_TARGET" || "$REQUESTED_TARGET" == "$RESTORE_DB" ]] || {
  echo "refusing: the restore target must be the only allowed target $ALLOWED_TARGET (got: $REQUESTED_TARGET)"; exit 2;
}
STATE_DIR="${STATE_DIR:-/data/restore-drill}"
DISK_FACTOR_MILLI=2200 # 2.2x in thousandths, so no floating point is needed
DRY_RUN="${DRY_RUN:-0}"
TZ="${TZ:-UTC}"
export TZ

db_name() { local u="${1%%\?*}"; echo "${u##*/}"; }
SOURCE_DB="$(db_name "$SOURCE_URL")"
# The drill must never restore over the database it dumped.
[[ "$SOURCE_DB" != "$RESTORE_DB" ]] || {
  echo "refusing: the restore target ($RESTORE_DB) must differ from the source database"; exit 3;
}

ADMIN_BASE="${ADMIN_URL%%\?*}"; ADMIN_QUERY=""
[[ "$ADMIN_URL" == *\?* ]] && ADMIN_QUERY="?${ADMIN_URL#*\?}"
RESTORE_URL="${ADMIN_BASE%/*}/${RESTORE_DB}${ADMIN_QUERY}"

mkdir -p "$STATE_DIR"
LOG="$STATE_DIR/restore-drill-$(date -u +%Y-%m-%dT%H%M%SZ).log"
META="$STATE_DIR/restore-drill.json"
PREFIX=""
[[ "$DRY_RUN" == "1" ]] && PREFIX="DRY RUN: "

log() { echo "$PREFIX$*" | tee -a "$LOG"; }

# --- 1. free disk on the target volume ------------------------------------------------------------
SOURCE_BYTES="$(psql "$SOURCE_URL" -v ON_ERROR_STOP=1 -Atqc 'SELECT pg_database_size(current_database())')"
[[ "$SOURCE_BYTES" =~ ^[0-9]+$ ]] || { log "cannot read the source database size"; exit 4; }
FREE_KB="$(df -Pk "$STATE_DIR" | awk 'NR==2 {print $4}')"
[[ "$FREE_KB" =~ ^[0-9]+$ ]] || { log "cannot read free disk on $STATE_DIR"; exit 4; }
NEEDED_KB=$(( (SOURCE_BYTES / 1024) * DISK_FACTOR_MILLI / 1000 ))
if (( FREE_KB < NEEDED_KB )); then
  log "aborting: not enough free disk on $STATE_DIR (need ${NEEDED_KB} KB for 2.2x of ${SOURCE_BYTES} bytes, have ${FREE_KB} KB)"
  exit 5
fi
log "source ${SOURCE_DB}: ${SOURCE_BYTES} bytes; free disk ${FREE_KB} KB, need ${NEEDED_KB} KB"

# --- 2. dump --------------------------------------------------------------------------------------
SERVER_VERSION="$(psql "$SOURCE_URL" -v ON_ERROR_STOP=1 -Atqc 'SHOW server_version')"
if [[ "$DRY_RUN" == "1" ]]; then
  log "would write a custom-format dump of ${SOURCE_DB} (server ${SERVER_VERSION})"
  log "would drop and recreate ${RESTORE_DB} on the same server"
  log "would load the dump into it and compare table fingerprints"
  log "would write ${META} and prune drill logs older than 90 days"
  exit 0
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
DUMP="$WORK/bed4book.dump"
pg_dump --format=custom --no-owner "$SOURCE_URL" > "$DUMP"
DUMP_BYTES="$(wc -c < "$DUMP" | tr -d ' ')"
DUMP_SHA="$(sha256sum "$DUMP" | cut -d' ' -f1)"
log "dump written: ${DUMP_BYTES} bytes sha256=${DUMP_SHA}"

if [[ -n "${BACKUP_ARCHIVE_DIR:-}" ]]; then
  mkdir -p "$BACKUP_ARCHIVE_DIR"
  ARCHIVE_DUMP="$BACKUP_ARCHIVE_DIR/bed4book-$(date -u +%Y%m%dT%H%M%SZ).dump"
  install -m 600 "$DUMP" "$ARCHIVE_DUMP"
  echo "${DUMP_SHA}  $(basename "$ARCHIVE_DUMP")" > "${ARCHIVE_DUMP}.sha256"
fi

# --- 3. load into the throwaway database only -----------------------------------------------------
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS ${RESTORE_DB}" -c "CREATE DATABASE ${RESTORE_DB}"
RESULT=failed
if pg_restore --no-owner --exit-on-error --dbname="$RESTORE_URL" < "$DUMP"; then
  RESULT=passed
else
  log "restore failed"
fi

# Same fingerprint as infra/scripts/backup-restore-drill.sh: row count of every public table plus md5
# of the critical tables and the booking number sequence, so an in-place edit is detected.
FINGERPRINT_SQL="
SELECT string_agg(t || '=' || n, ' ' ORDER BY t) FROM (
  SELECT table_name AS t,
         (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]::text AS n
    FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE') x;
SELECT 'bookings:' || md5(coalesce(string_agg(id::text || status || total::text, ',' ORDER BY id), '')) FROM bookings;
SELECT 'inventory:' || md5(coalesce(string_agg(id::text || allotment || '/' || reserved || '/' || price::text, ',' ORDER BY id), '')) FROM inventory_daily;
SELECT 'nights:' || md5(coalesce(string_agg(booking_id::text || stay_date || sell_price::text, ',' ORDER BY booking_id, stay_date), '')) FROM booking_nights;
SELECT 'users:' || md5(coalesce(string_agg(id::text || email || role || coalesce(agency_id::text, '-'), ',' ORDER BY id), '')) FROM users;
SELECT 'booking_no_seq:' || last_value FROM booking_no_seq;"
if [[ "$RESULT" == "passed" ]]; then
  if [[ -n "${DRILL_TAMPER_SQL:-}" ]]; then
    psql "$RESTORE_URL" -v ON_ERROR_STOP=1 -qc "$DRILL_TAMPER_SQL"
    log "tamper self-test SQL applied to ${RESTORE_DB}"
  fi
  SRC_FP="$(psql "$SOURCE_URL" -v ON_ERROR_STOP=1 -Atqc "$FINGERPRINT_SQL")"
  DST_FP="$(psql "$RESTORE_URL" -v ON_ERROR_STOP=1 -Atqc "$FINGERPRINT_SQL")"
  if [[ "$SRC_FP" == "$DST_FP" ]]; then
    log "RESTORE DRILL PASSED"
  else
    RESULT=failed
    log "RESTORE DRILL FAILED: restored copy differs"
  fi
fi

# --- 4. metadata, retention, alert ----------------------------------------------------------------
TS="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
cat > "$META.tmp" <<JSON
{
  "timestamp": "$TS",
  "result": "$RESULT",
  "bytes": $DUMP_BYTES,
  "sha256": "$DUMP_SHA",
  "sourceDatabase": "$SOURCE_DB",
  "restoreDatabase": "$RESTORE_DB",
  "postgresVersion": "$SERVER_VERSION"
}
JSON
mv "$META.tmp" "$META"
log "metadata written: $META (result $RESULT)"

# Drill logs are audit evidence for 90 days.
find "$STATE_DIR" -maxdepth 1 -name 'restore-drill-*.log' -type f -mtime +90 -delete

# Archive retention approved by the owner: 30 daily + 12 monthly.
if [[ -n "${BACKUP_ARCHIVE_DIR:-}" ]]; then
  mapfile -t DUMPS < <(find "$BACKUP_ARCHIVE_DIR" -maxdepth 1 -name 'bed4book-*.dump' -type f -printf '%f\n' | sort -r)
  declare -A KEEP=() MONTHS=()
  kept_daily=0; kept_monthly=0
  for name in "${DUMPS[@]}"; do
    stamp="${name#bed4book-}"; month="${stamp:0:6}" # YYYYMM
    keep=0
    if (( kept_daily < 30 )); then keep=1; kept_daily=$((kept_daily + 1)); fi
    if [[ -z "${MONTHS[$month]:-}" ]] && (( kept_monthly < 12 )); then
      MONTHS[$month]=1; kept_monthly=$((kept_monthly + 1)); keep=1
    fi
    (( keep == 1 )) && KEEP[$name]=1
  done
  for name in "${DUMPS[@]}"; do
    [[ -n "${KEEP[$name]:-}" ]] || rm -f "$BACKUP_ARCHIVE_DIR/$name" "$BACKUP_ARCHIVE_DIR/$name.sha256" "$BACKUP_ARCHIVE_DIR/$name.json"
  done
fi

# A failure opens (or updates) one tracking issue; a later green run closes it. The token and repo
# come from the Railway service variables and are never printed.
notify_github() {
  [[ -n "${GITHUB_TOKEN:-}" && -n "${GITHUB_REPOSITORY:-}" ]] || return 0
  local api="https://api.github.com/repos/${GITHUB_REPOSITORY}"
  local title="WEEKLY BACKUP RED — restore drill" auth="Authorization: Bearer ${GITHUB_TOKEN}"
  local listing number body payload
  listing="$(curl -sS -H "$auth" -H 'Accept: application/vnd.github+json' "${api}/issues?state=open&per_page=100" || echo '[]')"
  number="$(jq -r --arg t "$title" \
    '[.[] | select((.title == $t) and (has("pull_request") | not))][0].number // empty' <<<"$listing" 2>/dev/null || true)"
  body="Weekly restore drill ${RESULT} at ${TS} (dump ${DUMP_BYTES} bytes, sha256 ${DUMP_SHA})."
  if [[ -n "$number" ]]; then
    if [[ "$RESULT" == "passed" ]]; then
      payload="$(jq -nc --arg b "A later weekly drill passed (${TS})." '{body:$b}')"
      curl -sS -o /dev/null -X POST -H "$auth" "${api}/issues/${number}/comments" -d "$payload"
      curl -sS -o /dev/null -X PATCH -H "$auth" "${api}/issues/${number}" -d '{"state":"closed"}'
    else
      payload="$(jq -nc --arg b "$body" '{body:$b}')"
      curl -sS -o /dev/null -X POST -H "$auth" "${api}/issues/${number}/comments" -d "$payload"
    fi
  elif [[ "$RESULT" != "passed" ]]; then
    payload="$(jq -nc --arg t "$title" --arg b "$body" '{title:$t, body:$b}')"
    curl -sS -o /dev/null -X POST -H "$auth" "${api}/issues" -d "$payload"
  fi
}
notify_github || log "WARN: alert notification failed"

[[ "$RESULT" == "passed" ]] || exit 1
