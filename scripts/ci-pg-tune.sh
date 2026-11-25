#!/usr/bin/env bash
# CI-15: the CI Postgres service is a throwaway container, so it trades durability for disk I/O.
# The laptop runners were pinned at 100% disk busy by thousands of small fsync writes from TRUNCATE.
# This script turns those writes off on the test service only. It refuses any non-local host, so it
# can never reach staging or production.
set -euo pipefail

URL="${DATABASE_URL:-${1:-}}"
if [ -z "$URL" ]; then
  echo "CI-15 FAIL: DATABASE_URL is not set; nothing was tuned" >&2
  exit 2
fi

# Split the URL without echoing it: credentials must never reach the log.
rest="${URL#*://}"
hostport="${rest#*@}"
authority="${hostport%%/*}"
host="${authority%%:*}"
host="${host#[}"
host="${host%]}"

case "$host" in
  localhost|127.0.0.1|::1) ;;
  *)
    echo "CI-15 FAIL: refusing to tune Postgres on host '$host'; only the local CI service may be tuned" >&2
    exit 3
    ;;
esac

# The server job installs psql later, so fall back to the same docker image when psql is absent.
psql_cmd=(psql)
if ! command -v psql >/dev/null 2>&1; then
  if command -v docker >/dev/null 2>&1; then
    psql_cmd=(docker run --rm -i --network host postgres:16-alpine psql)
  else
    echo "CI-15 FAIL: no psql client and no docker to run one" >&2
    exit 4
  fi
fi

# CI-18 (issue #679): ALTER SYSTEM is cluster-wide, so this only needs a database that always exists.
# Each job exports its own database name in DATABASE_URL, but the mutation service starts with
# POSTGRES_DB=postgres and its harness creates the databases it uses. Connecting to the job database
# there failed with `FATAL: database "bed4book_test" does not exist` on every shard. The maintenance
# database `postgres` is created by the image in every container, so the tune always has a target.
TUNE_URL="${URL%/*}/postgres"
if [ "${rest#*/}" = "$rest" ]; then
  TUNE_URL="$URL/postgres" # a URL without a database path keeps its authority
fi

# ALTER SYSTEM writes postgresql.auto.conf; pg_reload_conf makes it live without a restart.
# One -c per setting keeps each statement in the argv (and out of a stdin heredoc) so the contract
# test can see exactly what was sent.
"${psql_cmd[@]}" "$TUNE_URL" -v ON_ERROR_STOP=1 -q \
  -c "ALTER SYSTEM SET fsync=off" \
  -c "ALTER SYSTEM SET synchronous_commit=off" \
  -c "ALTER SYSTEM SET full_page_writes=off" \
  -c "SELECT pg_reload_conf()"

echo "CI-15: local CI Postgres tuned (fsync=off, synchronous_commit=off, full_page_writes=off)"
