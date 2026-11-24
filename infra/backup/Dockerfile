# GL2b (task #474) — Railway cron service for the weekly restore drill.
# Staging Postgres has no TCP proxy and must not get one: this image runs inside Railway, reaches the
# private database network and restores into bed4book_restore_weekly on the same server.
# The script needs a PostgreSQL client (pg_dump/pg_restore/psql) and bash; no Node, no app code.
FROM postgres:16-alpine

RUN apk add --no-cache bash coreutils findutils jq

WORKDIR /drill
COPY railway-restore-drill.sh /drill/railway-restore-drill.sh
RUN chmod +x /drill/railway-restore-drill.sh

# Restore metadata and per-run logs live on the mounted volume (STATE_DIR), not in the image.
ENV STATE_DIR=/data/restore-drill TZ=UTC
VOLUME ["/data"]

ENTRYPOINT ["/drill/railway-restore-drill.sh"]
