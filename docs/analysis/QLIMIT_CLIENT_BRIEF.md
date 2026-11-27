# QLIMIT_CLIENT_BRIEF — S4-053/054 client query limits: V1 or V2 (owner decision brief)

Task: #1332 (Claude, 27 Nov 2026). This page supports the open owner decision in #1196 §6. It states what the
spec requires, what exists today, and what each option builds or leaves out, with file references. Nothing here
is decided or recommended.

Base measured: `claude/clever-thompson-awnwcc` @ `1d24a985e` (27 Nov 2026 20:53Z).
Supplier-side code measured on PR #1225 `feature/query-limit-1` @ `32142ef3` (open, ACCEPTED).

## 1. What the spec requires — S4.15

`docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md` S4.15 is **not on base** (the file ends at S1.28 there). It exists
at PR #1120 head `f539f477`, lines 123-128. Title: "Sorgu sınırları — tedarikçi ve müşteri (owner kararı, 27
Kasım 2026)". Two halves:

**Supplier side (outbound), quoted rule:** supplier başına dakikalık ve günlük azami sorgu; bölge/otel izin ya
da hariç listesi; "önce önbellek" modu; sınıra gelince o tedarikçi aramada atlanır, kendi ürünlerimiz etkilenmez.
Tests **S4-050** (limit exceeded -> supplier skipped, own products return), **S4-051** (region/hotel list
enforced), **S4-052** (cache-first, live check before booking preserved), **S4-055** (setting change audited,
80 % warning to owner and ATLAS).

**Client side (inbound), quoted rule:** müşteri hesabı başına dakikalık ve günlük azami arama; **arama / satış
oranı** (look-to-book) eşiği; eşik aşılınca seçilen davranış: yavaşlatma, yalnız önbellekten cevap veya geçici
durdurma. Sınır aşımında müşteriye standart hata kodu (**429 RATE_LIMITED**) ve tekrar deneme süresi döner;
panel kullanıcılarının normal araması bu sınırdan etkilenmez.
Tests **S4-053** (client limit exceeded -> 429 + retry-after), **S4-054** (look-to-book threshold -> chosen
behaviour applied).

Management rule for both halves: settings live under Integrations in the operator panel, every change is audited
(who / ATLAS, old -> new), daily usage and an 80 % warning go to the owner and ATLAS, and the values are not
hardcoded.

The client half names "API / XML ile bağlanan acente ve DMC'ler, S4.3" as the subject. So S4-053/054 presuppose
an S4.3 client account layer.

## 2. What exists today

### 2.1 Supplier side — built, in PR #1225 (not merged)

| Piece | Where | State |
| --- | --- | --- |
| Tables `supplier_query_limits`, `supplier_query_usage_minute`, `supplier_query_usage_day` | `server/migrations/168_supplier_query_limits.sql:3/15/22` | built |
| `cache_first boolean NOT NULL DEFAULT false` | `168_...sql:11` | stored only |
| Read/create/update helpers, column list includes `cache_first` | `server/suppliers/limits.ts:14/19/28/53/60/80` | built |
| Gate in the search fan-out (`checkSupplierQuery`), audit `supplier.limit_skipped` | `server/app.ts` (1 occurrence of the audit action) | built |
| Operator routes `GET`/`PUT /api/operator/integrations/limits[/:supplier]` | `server/app.ts`, `server/report-routes.ts` | built |
| Tests | `tests/server/supplier-query-limits.integration.test.ts` (S4-050a/b, S4-051a/b/c, S4-055a/b) | 7 tests |

The cache-first flag is written by the PUT route and returned by the GET route, but **no read of `cacheFirst`
exists outside `server/suppliers/limits.ts`** (`git grep cacheFirst origin/feature/query-limit-1 -- server` lists
only that module), so S4-052 changes nothing in the call path yet. That is the documented deferral in
`QLIMIT-CASES.md` (#1264, PR open) row S4-052.

### 2.2 Client side — nothing exists

| What S4-053/054 needs | Base `1d24a985e` |
| --- | --- |
| Client account table (`api_clients` or equivalent) | absent — `git grep api_client <base> -- server` returns nothing |
| API/XML client authentication | absent — `server/outbound-api.ts` does not exist on base |
| 429 with retry-after for a client | absent — `git grep RATE_LIMITED <base> -- server` returns nothing |
| Per-client counters | absent |
| Look-to-book counter | absent |

The only working precedent in the repo is the V2 outbound API on PR #581 `feature/out2b-sandbox-key`:
`server/outbound-api.ts:137` returns `429 RATE_LIMITED` "Rate limit exceeded for this key.", and the key
authentication block sits at `:118-142` with a fixed 60 s bucket per key. So the error shape and a coarse
per-key bucket already have a design, but they are not on base and they are not per-client-minute/day.

`PILOT_DATA_V1.md` §5.7 (#755) and the pilot run sheet (`PILOT_RERUN_PLAN.md`, PR #1337) list only panel
accounts; no API/XML client account is part of the pilot data set.

## 3. Option (a) — keep S4-053/054 in V1, build a minimal S4.3 client account

Minimum work list, derived from the spec text and the existing supplier-side pattern:

| # | Piece | Shape | Size |
| --- | --- | --- | --- |
| a1 | `api_clients` migration | id, agency_id, key_id, secret_hash, active, created_at; per-minute/per-day defaults NULL = unlimited | S |
| a2 | Client auth middleware | `Authorization: ApiKey <keyId>:<secret>` (same shape as #581 `:118-142`); reject inactive key with 401 | S |
| a3 | Client query counters | minute + day tables mirroring `supplier_query_usage_*` (`168_...sql:15/22`), keyed by client | S |
| a4 | 429 path | `RATE_LIMITED` + retry-after header on the client search route (error text precedent #581 `:137`) | S |
| a5 | Look-to-book counter | search count / booking count per client per day, threshold + chosen behaviour (throttle, cache-only, suspend) | M |
| a6 | Operator panel | Integrations > query limits: client rows, usage today, 80 % warning; audit on change (supplier routes already model this) | M |
| a7 | Tests | S4-053a (minute cap -> 429 + retry-after), S4-053b (day cap), S4-054a (threshold -> chosen behaviour), S4-054b (panel users unaffected), S4-055c (client limit change audited) | M |
| a8 | Mutation entries | at least one per gate (429 path, look-to-book branch) | S |
| a9 | Spec/QA rows | `QLIMIT-CASES.md` rows for S4-053/054 change from "no test / not built" to a case table; readiness gate text | S |

What option (a) still does **not** cover, even after a1-a9: XML transport (the spec says API/XML), per-client
scopes, client-facing documentation, and any SLA. Those stay open with the V2 outbound API.

## 4. Option (b) — move S4-053/054 to V2 with the outbound API

**Ships in V1:** the supplier half only (S4-050, S4-051, S4-055 supplier rows, and S4-052 once cache-first is
wired). This is exactly what PR #1225 builds today.

**Leaves out of V1:** client identity (a1, a2), client counters (a3), the 429 client path (a4), look-to-book
(a5), the client rows of the operator screen (a6), tests S4-053/054.

**Document consequences of (b):** `QLIMIT-CASES.md` (#1264) keeps S4-053/054 as "not built", the readiness
matrix keeps S4.15 at PARTIAL (4 of 6 IDs covered), and `docs/PRODUCTION_READINESS.md` must say that API/XML
clients cannot be onboarded in V1 — no client account exists to limit.

## 5. Risk comparison (facts, not a recommendation)

| Risk | Option (a) | Option (b) |
| --- | --- | --- |
| Supplier cost from an unmetered client | closed for anything routed through the client account | open: any API/XML integration before V2 has no client cap; the supplier cap (#1225) still protects spend globally |
| Pilot / launch scope | adds a client account layer plus UI and 5 tests before launch | launch needs no client account; pilot data set has none |
| Spec compliance at launch | S4-053/054 green | S4-053/054 red; S4.15 PARTIAL in readiness |
| Rework if reversed later | low: the client layer is additive to the supplier pattern | medium: client identity + counters + UI built later against a live outbound API (#581), so the auth and 429 shapes must be reconciled then |
| Merge-order risk | touches the same `server/app.ts` search path as #1225; must land after it | none beyond #1225 |
| Owner/ATLAS warning surface | one more row group in the Integrations screen | unchanged |

## 6. Inputs the decision needs

1. Does any API/XML client onboard before the V2 outbound API? The spec names S4.3 accounts as the subject; if
   the answer is "no client before V2", S4-053/054 have no subject in V1 even if built.
2. Is a look-to-book threshold meaningful with zero client accounts in the pilot data set (`PILOT_DATA_V1.md`
   §5.7)?
3. If (a) is chosen, does the client account land before or after #1225, and does it reuse the #581 ApiKey shape
   or a separate one? (#581 is V2 and open.)

## 7. TR özeti (kısa)

S4.15 iki yarımdan oluşur: tedarikçi (giden) ve müşteri (gelen). Tedarikçi yarısı #1225'te hazır (tablolar,
`server/suppliers/limits.ts`, Integrations uçları, 7 test); "önce önbellek" bayrağı saklanıyor ama arama yolunda
okunmuyor. Müşteri yarısı (S4-053/054) base'de **hiç yok**: `api_clients` tablosu, istemci kimlik doğrulaması, 429
ve look-to-book sayacı yok; base'de `RATE_LIMITED` metni bile geçmiyor. Tek örnek V2 outbound API'sinde (PR #581
`server/outbound-api.ts:137`).

Seçenek (a) V1'de minimal istemci hesabı: tablo + ApiKey auth + sayaçlar + 429 + look-to-book + operatör ekranı +
5 test (S4-053a/b, S4-054a/b, S4-055c). Seçenek (b) S4-053/054'ü V2'ye taşır: V1'de yalnız tedarikçi yarısı
kalır, API/XML istemcisi V1'de açılamaz ve S4.15 readiness'ta PARTIAL kalır. Karar için üç girdi §6'da.

## 8. Evidence

| Claim | Command / path |
| --- | --- |
| S4.15 text and test IDs | PR #1120 head `f539f477`, `docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md:123-128` |
| Spec absent on base | `git cat-file -e <base>:docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md` -> file is 122 lines, ends at S1.28 |
| Supplier tables/flag | `168_supplier_query_limits.sql:3/11/15/22` on `origin/feature/query-limit-1` |
| cache-first stored only | `git grep -n cacheFirst origin/feature/query-limit-1 -- server` (plus `cache_first` in the migration) -> only `limits.ts` + migration |
| No client layer on base | `git grep -n "api_client" <base> -- server` -> empty; `git cat-file -e <base>:server/outbound-api.ts` -> absent |
| No 429 on base | `git grep -n "RATE_LIMITED" <base> -- server` -> empty |
| 429 precedent | `origin/feature/out2b-sandbox-key:server/outbound-api.ts:137`, auth `:118-142` |
| 7 supplier tests | `tests/server/supplier-query-limits.integration.test.ts` on `origin/feature/query-limit-1` |
| Owner decision text | #1196 §6 "Open owner decisions" (issue body; S4-053/054 line, opened 27 Nov 08:05) |
