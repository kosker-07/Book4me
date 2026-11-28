# S1.12 — FX rate memory read, manual pin, privacy retention/masking, TOTP coverage

Issue: #672. Base measured: `claude/clever-thompson-awnwcc` @ `baa88f1`.

Every clause of this task already has a test that proves the behaviour. No product code
was added. The two clauses that live on the base branch now carry their spec ID in the
test name, so `grep S1-097 tests/` and `grep S1-122 tests/` find them.

| Clause | Behaviour | Test | Branch |
|---|---|---|---|
| S1-097 | A warm search reads rates from memory and issues no `fx_rates` query | `tests/server/fx-cache.test.ts` — `S1-097 J13 FX cache invalidates after rate update` | base |
| S1-098 | Manual pin wins over automatic, expires back to automatic, audited | `tests/server/fx-override.integration.test.ts` — S1-098a–e | PR #478 |
| S1-120 | Retention periods, irreversible anonymisation, legal holds kept | `tests/server/privacy-retention.integration.test.ts` — S1-120a–f | PR #436 |
| S1-121 | Field-based masking in lists and exports | `tests/server/masking.integration.test.ts` — S1-121a–e | PR #469 |
| S1-122 | TOTP 2FA mandatory for operator and DMC admins | `tests/server/f4-totp.integration.test.ts` — `S1-122 F4 …` (6 cases) | base |

Mutation registry follows the new names: M38 expects `S1-097 J13 FX cache invalidates
after rate update`, M50 expects the first word `S1-122`.

Why the other clauses are not re-tested here: S1-098, S1-120 and S1-121 need code that
only exists on their own open PR branches (`server/finance-routes.ts` + migration 115,
retention job + migration 114, `server/masking.ts`). Duplicating those tests on this
branch would either fail red against missing code or copy work owned by PR #478, #436
and #469.
