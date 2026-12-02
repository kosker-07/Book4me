# BED4BOOK — Production Readiness Runbook (J24)

**Status:** Draft for Claude review. **This document does not authorize environment creation, DNS changes or deployment.** Source reference: `claude/clever-thompson-awnwcc`; Phase 1 acceptance: [Issue #59](https://github.com/kosker-07/Book4me/issues/59).

## 1. Environment architecture
- Create a **separate Railway production environment** only after explicit owner authorization. Use a **separate PostgreSQL instance and volume**; never share staging database credentials, volume, mail webhook, AI keys or session secret.
- Staging: `BED4BOOK / staging / bed4book-api`, disposable test data, validation domain `agent.bed4book.com` (current intended staging). Production: isolated secrets, backups, least-privilege access, monitored deployment, own service domain. Do not point `agent.bed4book.com` to production before the cutover approval and verified rollback route.
- Keep corporate website entirely separate. Never run destructive PG integration tests against staging or production.

## 2. Environment variable inventory — **names and purposes only; no values**
Source scan of `server/` (including AI, mail, CLI) identified the following direct `process.env` names. Check any additional `infra/` and workflow references at implementation review.

| Variable | Purpose | Notes |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection | Required; production DB only |
| `DATABASE_SSL` | PG TLS configuration | Validate for hosting topology |
| `PGPOOL_MAX` | PostgreSQL pool size | Was `DB_POOL_MAX` before PR #65; after #65 merges, `DB_POOL_MAX` is ignored. Default 20 |
| `SESSION_SECRET` | Session signing | Required, unique per environment |
| `NODE_ENV` | Runtime mode | production |
| `PORT` | HTTP listening port | Railway-provided |
| `TRUST_PROXY` | Reverse-proxy trust | Verify with actual proxy topology |
| `ADMIN_EMAIL` | Initial admin bootstrap | Controlled initialization |
| `ADMIN_PASSWORD` | Initial admin bootstrap | Sensitive; do not log |
| `MAIL_SECRET_KEY` | Encrypted mail credentials | Required for encrypted mail settings |
| `RESEND_API_KEY` | Resend outbound/inbound provider API | Optional only if mail features disabled |
| `RESEND_WEBHOOK_SECRET` | Inbound webhook signature verification | Required when inbound webhook enabled |
| `MAIL_FROM_ADDRESS` | Outbound sender | Verify domain |
| `MAIL_WORKER` | Mail queue worker enablement | Configure only after readiness |
| `PUBLIC_BASE_URL` | Absolute URLs in reminders | Must match authorized public domain |
| `REMINDER_WORKER` | Booking reminder worker | Controlled worker startup |
| `FX_MAX_AGE_HOURS` | FX freshness threshold | Establish business policy |
| `AI_WORKER` | AI background worker enablement | Budget and approval controls required |
| `ANTHROPIC_API_KEY` | AI model access | Optional until AI capability enabled; secret |
| `OWNER_EMAIL` | Owner notification destination | Added by PR #52; required for owner notifications after J9, no default |
| `AI_CENTER_URL` | Owner-facing AI Center URL | Added by PR #52; required for owner notifications after J9, no default |
| `SEARCH_PROFILE` | Search profiling diagnostics | Added by PR #65; debug only, **must remain unset in production** |
| `PROFORMA_ISSUER_LEGAL_NAME` | Proforma issuer registered company name | GL4 bootstrap value; platform settings win once saved |
| `PROFORMA_ISSUER_ADDRESS` | Proforma issuer registered address | GL4 bootstrap value; platform settings win once saved |
| `PROFORMA_ISSUER_TAX_OFFICE` | Proforma issuer tax office | GL4 bootstrap value; platform settings win once saved |
| `PROFORMA_ISSUER_TAX_NUMBER` | Proforma issuer tax number | GL4 bootstrap value; platform settings win once saved |
| `PROFORMA_ISSUER_PHONE` | Proforma issuer contact phone | Optional; printed when set |
| `PROFORMA_ISSUER_EMAIL` | Proforma issuer contact email | Optional; printed when set |

**Version-aware inventory:** The current base uses `DB_POOL_MAX`; PR #65 changes the effective name to `PGPOOL_MAX` (default 20) and introduces `SEARCH_PROFILE`. PR #52 introduces `OWNER_EMAIL` and `AI_CENTER_URL` for owner notifications. These names are documented as pending PR changes, not claims that they already exist in the current base. **Re-scan `process.env` after every merge that touches `server/`.** Review indirect environment readers and deployment configuration before declaring the inventory exhaustive.

## 3. Backups and restore drill
1. Enable daily PostgreSQL backups or verified `pg_dump` automation with independent storage. Proposed retention: **30 daily backups + 12 monthly backups**, subject to owner approval and storage/security requirements. Encrypt at rest and restrict restore access.
2. Record timestamp, DB version, checksum, backup size and success alert; monitor failures daily.
3. Weekly disposable-DB restore drill: provision isolated PG16-compatible test DB, restore the latest backup, validate checksum, run migration/status check and read-only integrity queries, verify ledger balancing and representative booking/agency counts. Never overwrite staging/production. Automated by a Railway cron service (`infra/backup/railway.json`, Mondays 03:00 UTC) that runs `infra/backup/railway-restore-drill.sh` on the private database network, because staging Postgres has no TCP proxy and must not get one. The service needs owner approval and its variables (`SOURCE_URL`, `ADMIN_URL`, `STATE_DIR`); see `docs/RESTORE_DRILL.md`. The script refuses a restore database that equals the source database (exit 3).
4. Preserve a dated drill artifact, measured RTO/RPO and approval record. Each run keeps `restore-drill.json` (result, dump size, sha256, server version) plus per-run logs on the persistent volume for 90 days; a red run opens `WEEKLY BACKUP RED — restore drill` and a later green run closes it. Archive pruning keeps 30 daily + 12 monthly copies (`infra/scripts/backup-metadata.mjs`); independent object storage still needs the owner's decision.
5. Before any migration, take and verify a fresh restore point; document the restore owner and rollback decision.

## 4. AI operations
- Store `ANTHROPIC_API_KEY` in Railway secret management; rotate on exposure, isolate staging/production.
- Set and enforce **per-agent/per-run token budgets**, daily aggregate token ceiling and monetary spending cap before production. Thresholds require owner sign-off; alert at 70/90/100%, halt new nonessential runs at the cap.
- Missing key: core deterministic search, booking, pricing, inventory and ledger must continue; AI-dependent requests return an explicit unavailable/error status and never silently approve or mutate commercial records. Verify actual behavior in tests.
- Audit every AI run, approval, rejection, cost and tenant scope. No seller identity, net price, margin or platform fee in AI prompts.

## 5. Release and rollback
1. Confirm exact merged SHA, full applicable CI (server, mutation, web; zero skipped tests), Phase 1 sign-off and migration review.
2. Schedule maintenance window with owner; announce possible read-only/booking freeze if schema or data migration requires it. Verify backup restore point.
3. Deploy to isolated production environment; inspect migration output, startup, `/ready`, logs, metrics and smoke test; watch for **at least five minutes** with no crash/restart.
4. On failure, stop traffic cutover, rollback to last successful Railway deployment, and if migration is incompatible follow **tested database restore/forward-fix** procedure; application rollback alone may not revert schema.
5. DNS cutover: verify production URL and TLS first, then change `agent.bed4book.com` only with explicit owner approval; use planned TTL and monitor propagation. Rollback DNS to known-good target if necessary. Never alter corporate DNS.
6. Record SHA, deployment ID, migration version, /ready, smoke results, DNS time, incident/rollback and owner approval.

## 6. Mandatory pre-live gates

Status tokens: **GREEN** = evidence in this repository or in CI; **AMBER** = partially evidenced, work in flight; **PENDING** = not started; **BLOCKED** = depends on an open item or an owner decision. Each line states its own `as of` date. Re-check a line only when its evidence moves.

- [ ] [BLOCKED] Issue [#59](https://github.com/kosker-07/Book4me/issues/59) full Phase 1 definition met: tenant access, DMC users, hotel/room/contract/manual import, price/distribution, search/booking/voucher/proforma/cancel/finance, **existing AI Center**, session, audit and security. — as of 2026-11-22: #59 is still OPEN; the slice is tracked by the P0 work list below, so this gate cannot close before that list is empty.
- [ ] [BLOCKED] Zero unresolved P0; documented owner acceptance of P1 exceptions. — as of 2026-11-22: 8 open issues carry a `P0` title prefix (#14, #16, #17, #18, #59, #60, #191, #196). No owner acceptance of P1 exceptions is recorded in the repository. Close these or record the acceptance before release.
- [ ] [GREEN] J11a [PR #70](https://github.com/kosker-07/Book4me/pull/70) real PG end-to-end API test green, including buyer secrecy and inventory release exactly once. — as of 2026-11-22: PR #70 merged 2026-11-14 as `9085d9c`; the case lives in `tests/server/phase1-api.integration.test.ts` (`J11a phase-1 API: … inventory`, skipped only when `DATABASE_URL` is unset) and ran green in nightly CI run 44454990711 (`server` job, `npm run test:server`).
- [ ] [GREEN] Tenant 404 sweep J16, finance tenant J8a and M37–M40 mutation evidence reviewed. — as of 2026-11-22: `tests/server/tenant-404-sweep.integration.test.ts`, `tenant-404-booking`, `tenant-404-admin-j16c` and `finance-tenant` hold 7 cases; M37, M38 and M40 are registered in `tests/ci/ci3-baseline.json` with mutation files under `infra/mutations/`; the gate text says "M37–M40" but **M39 is not defined in the baseline and has no mutation file** — either add it or correct the gate wording. All 10 mutation shards plus `mutation-final` reported success in nightly run 44454990711 (that run's plan; the shard count follows the affected-mutation set). Note the runtime sweep still covers only the routes listed in `tests/server/tenant-404-route-inventory.md`, so extend the inventory when new tenant routes land.
- [ ] [PENDING] 100 concurrent requests against five allotments: no oversell, stable price snapshot. — as of 2026-11-22: no such test exists in the base; the red spec is draft [PR #423](https://github.com/kosker-07/Book4me/pull/423) (`feature/l2-gl3-oversell-100x5`), whose checks are still cancelled/skipped. Gate closes only on a green 100×5 run on real PG.
- [ ] [AMBER] Backup and restore drill successful; credentials/rotation, monitoring, alerting and rollback rehearsed. — as of 2026-11-22: the drill itself is proven — step "Backup → restore drill (and self-test that a tampered restore fails)" succeeded in nightly run 44862581994, and [PR #422](https://github.com/kosker-07/Book4me/pull/422) adds the weekly schedule with metadata, artifact and alerting. Credentials/rotation, production monitoring/alerting and a rehearsed rollback (§5) are still unrehearsed, so this line stays AMBER.
- [ ] [BLOCKED] Separate production DB, outbound email configuration, AI budget, health checks and domain ownership approved. — as of 2026-11-22: `/ready` exists (`server/app.ts`, `SELECT 1` probe) but only checks the DB; GL1 env validation and startup checks are in flight on `feature/gl1-ready-startup-checks` ([#411](https://github.com/kosker-07/Book4me/issues/411)). Separate production DB, outbound mail, AI budget caps and `agent.bed4book.com` ownership all need explicit owner authorization (§1, §4, §5) and cannot be closed from inside the repository.

**Gate summary:** 2 GREEN, 1 AMBER, 3 BLOCKED, 1 PENDING — as of 2026-11-22. Baseline evidence: green nightly run 44454990711 (all 10 mutation shards + `mutation-final` + `server` + `perf`); nightly run 44862581994 (21 Nov, head `c735e42`) failed only because mutation shard 9 aborted in `npm ci`: `esbuild` install hit `spawnSync ... ETXTBSY` (a dependency-install race, not a mutation result); the 21 Nov nightly is the newest completed run, the 22 Nov 02:48 UTC run 44977752372 is still queued as of 03:35 UTC; nightly cron `0 23 * * *` on the owner's self-hosted runner. Contracts for the tokens and stamps above are enforced by `tests/ci/gl6-readiness-gates.test.mjs`.

## 7. Proforma issuer identity
Proforma must show the authorized **BED4BOOK issuing legal entity** (registered company name, registered address, tax office, tax number and any required contact fields), never the hidden supplier DMC.

Verified entry points (GL4, `server/proforma-issuer.ts`):
1. **Platform settings** — `PUT /api/admin/platform-settings` (`system_admin`), read back with `GET /api/admin/platform-settings`. This is the runtime entry point; the web back office exposes the same fields.
2. **Deployment environment** — `PROFORMA_ISSUER_LEGAL_NAME`, `PROFORMA_ISSUER_ADDRESS`, `PROFORMA_ISSUER_TAX_OFFICE`, `PROFORMA_ISSUER_TAX_NUMBER`, `PROFORMA_ISSUER_PHONE`, `PROFORMA_ISSUER_EMAIL` provide the bootstrap identity until an admin saves the settings row. The database wins field by field; blank or whitespace-only values count as unset.

`issueProforma()` (`server/app.ts`) resolves the identity before allocating a number. If any of `legal_name`, `address`, `tax_office`, `tax_number` is missing it returns `409 PROFORMA_ISSUER_INCOMPLETE` with a `missing[]` list and writes no proforma row, so a refused issue consumes no number. The stored PDF is immutable: an already-issued proforma stays downloadable after a later settings change. Tests: `tests/server/j24-proforma-issuer.integration.test.ts` and `tests/server/gl4-proforma-issuer-config.integration.test.ts`.

## 8. Current staging evidence (read-only snapshot, 14 Nov 2026)
Railway project `BED4BOOK`, staging services `bed4book-api` and `Postgres`. PG volume `postgres-volume`: provisioned 5,000 MB; sampled disk usage ~0.180 GB. Staging API variable inventory lacks `ANTHROPIC_API_KEY`, `AI_WORKER`, `MAIL_WORKER`, `RESEND_WEBHOOK_SECRET`, `MAIL_FROM_ADDRESS`, `PUBLIC_BASE_URL`, `REMINDER_WORKER`, `PGPOOL_MAX` (after #65; current base still uses `DB_POOL_MAX`; defaults may apply). These are observations, **not instructions to set variables**. Backup enablement remains unverified and is a pre-live blocker; the staging Postgres image is version 16. The proforma issuer-data entry point is also unverified and a pre-live blocker.

## 9. Production restore procedure

### 9.1 Restore from Railway backup
If a Railway automated backup/snapshot exists:
1. Open the Railway project dashboard → PostgreSQL service → Backups tab.
2. Select the backup to restore (by timestamp).
3. Click **Restore** and choose a new PostgreSQL service (do not overwrite production).
4. Record: backup timestamp, PostgreSQL version, backup size, checksum, restore start/end time.
5. Run smoke checks (section 9.3) against the restored service.
6. If smoke checks pass, update production connection string to point to the restored service only with explicit owner approval.

### 9.2 Restore from pg_dump into a new DB
Use the same drill as CI (`infra/scripts/backup-restore-drill.sh`):
```bash
SOURCE_URL=postgres://user:pass@host:5432/bed4book \
ADMIN_URL=postgres://user:pass@host:5432/postgres \
RESTORE_DB=bed4book_restore_production \
infra/scripts/backup-restore-drill.sh
```
1. Dump the source database with `pg_dump --format=custom --no-owner`.
2. Record dump sha256 and byte size.
3. Create a new empty database on the same server.
4. Restore with `pg_restore --no-owner --exit-on-error`.
5. Run fingerprint comparison (row counts per public table + checksums for bookings, inventory_daily, booking_nights, users, booking_no_seq).
6. If fingerprints match, the restore is valid.

### 9.3 Smoke checks after restore
Run against the restored database (read-only):
- `GET /ready` → `{"database":"up"}`
- Row counts: `SELECT count(*) FROM agencies; SELECT count(*) FROM hotels; SELECT count(*) FROM bookings;`
- Latest booking exists and status is one of: draft, pending, approved, cancelled
- Voucher generation for an approved booking returns `%PDF-`
- No oversell: `SELECT rate_plan_id, stay_date, sum(reserved) FROM inventory_daily GROUP BY rate_plan_id, stay_date HAVING sum(reserved) > max(allotment)` returns zero rows

### 9.4 RTO / RPO targets (owner to confirm)

| Metric | Target | Notes |
|--------|--------|-------|
| RPO | ≤ 24 h | Maximum acceptable data loss; daily backup required |
| RTO | ≤ 2 h | Maximum acceptable downtime from incident declaration to service restored |

### 9.5 Drill log template

| Field | Value |
|-------|-------|
| Drill date | |
| Drill type | Railway backup / pg_dump |
| Source DB | |
| Restore DB name | |
| Backup timestamp | |
| PostgreSQL version | |
| Backup size | |
| Backup sha256 | |
| Restore start | |
| Restore end | |
| Fingerprint match | yes / no |
| Smoke checks pass | yes / no |
| Issues | |
| Owner approval | |
