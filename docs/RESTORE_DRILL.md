# Weekly restore drill inside Railway — runbook (GL2b, task #474)

Status: RUNBOOK — the Railway service still needs **owner approval** before the first scheduled run.
Script: `infra/backup/railway-restore-drill.sh` · Service: `infra/backup/railway.json` + `infra/backup/Dockerfile`

## Why the drill runs inside Railway

Staging Postgres has no TCP proxy, and it must not get one. A GitHub Actions job therefore cannot reach
the database. The drill runs as a **Railway cron service** on the same private network as the database,
and it restores into a throwaway database on the same server. Nothing leaves the private network, and
no database URL is stored in GitHub.

## What one run does

1. Read `pg_database_size` of the source and the free disk on the state volume. Abort (exit 5) when free
   disk is below 2.2x the database size, so a big dump cannot fill the volume.
2. `pg_dump --format=custom` the source into a temporary file.
3. `DROP DATABASE IF EXISTS bed4book_restore_weekly` and `CREATE DATABASE bed4book_restore_weekly` on the
   same server. This is the only database the drill ever writes to.
4. `pg_restore --exit-on-error` the dump into that database.
5. Compare per-table row counts and content checksums (md5 of bookings, inventory_daily,
   booking_nights, users and `booking_no_seq`) between source and restored copy.
6. Write `restore-drill.json` (result, dump size, sha256, server version, timestamp) to the state volume.
7. Prune drill logs older than 90 days. When `BACKUP_ARCHIVE_DIR` is set, keep 30 daily and 12 monthly
   dumps, with their `.sha256` and `.json` sidecars.
8. On failure, open (or comment on) one GitHub issue titled `WEEKLY BACKUP RED — restore drill`. A later
   green run comments on it and closes it. The search matches the exact title with `jq`, so a red week
   never opens a duplicate.

Exit codes: `0` passed · `1` restore or comparison failed · `2` bad target name · `3` source equals
target · `4` cannot read size or disk · `5` not enough free disk.

## Cron schedule

`railway.json` sets `deploy.cronSchedule` to `0 3 * * 1` — Mondays 03:00 UTC. Change that one field to
change the schedule. The service is not long-running: Railway starts it for the cron tick and it exits.

## Service variables (set in Railway, never in the repo)

| Variable | Purpose |
| --- | --- |
| `SOURCE_URL` | connection string of the database to dump, private network |
| `ADMIN_URL` | maintenance database on the same server, for example `.../postgres` |
| `STATE_DIR` | volume path for metadata and logs (default `/data/restore-drill`) |
| `BACKUP_ARCHIVE_DIR` | optional dump archive; retention 30 daily + 12 monthly |
| `GITHUB_TOKEN` | token that may open issues on `GITHUB_REPOSITORY` |
| `GITHUB_REPOSITORY` | `kosker-07/Book4me` |
| `DRY_RUN` | `1` validates config and prints the plan, reads the source size, writes nothing |

`RESTORE_DB` is fixed to `bed4book_restore_weekly`. A different value is refused.

## Dry run

`DRY_RUN=1` prints the plan and exits 0. It runs two read-only `psql` queries on the source (database
size, server version) and writes nothing: no dump, no drop, no restore. Use it to confirm the variables
and the free-disk check after a variable change, before the next cron tick.

## Self-test

`DRILL_TAMPER_SQL` runs on the restored copy and must make the comparison fail. This proves the
comparison detects a difference:

```bash
DRILL_TAMPER_SQL="UPDATE bookings SET total = total + 1" DRY_RUN=0 ... infra/backup/railway-restore-drill.sh
# expected: RESTORE DRILL FAILED, exit 1
```

## Owner approval and first run

Before the first scheduled run the owner must approve: the Railway service, the volume, the six
variables above, and the free-disk threshold (2.2x). This runbook and the service files are provided by
the agent; the agent does not create the Railway service and does not change environment variables.

## Checksums and audit trail

Each run keeps `restore-drill.json` with the dump size and sha256. The dump itself is temporary unless
`BACKUP_ARCHIVE_DIR` is set. The reusable dump tooling is `infra/scripts/backup-restore-drill.sh` and
`infra/scripts/backup-metadata.mjs`.

## Related documents

- `docs/PRODUCTION_READINESS.md` §3 — readiness requirement for the weekly drill.
- `infra/runbooks/backup-restore.md` — manual backup and restore steps, and the renderer-side drill.
