# I18N-AUDIT-1 — EN/TR/AR/RU parity, hard-coded text, RTL

Audit of the web UI translation state for issue #777, written for the
Claude-PC language pass. Docs only: no `web/` or `server/` file is touched by
this PR.

- Base: `d43e63a` (`claude/clever-thompson-awnwcc`)
- Scope: `web/i18n.js`, `web/app.js`, `web/service.js`, `web/styles.css`, plus every
  `web/*.js` that renders UI text
- Method: parse the four dictionaries out of `web/i18n.js`, scan every quoted
  literal in `web/app.js` and `web/service.js`, and classify each one. Commands are
  in §9 so the numbers can be re-derived after a rebase.
- Graphify: not available in this worker; see the PR body for the verdict read over REST.

## 1. Verdict in one screen

| # | Finding | Size | Action for Claude-PC |
| --- | --- | --- | --- |
| 1 | Dictionary parity is clean today | 283 keys × 4 languages, `equalKeys()` = true | keep the guard in CI (§6) |
| 2 | Two open docs PRs propose **two different key families for the same screen** | `filters.*` (26) vs `filter.*` (25), 12 concepts collide | pick one before any implementer starts (§2) |
| 3 | Hard-coded UI text | **311 occurrences on 282 lines** (`app.js` 276, `service.js` 35) | 61 are already covered; **250 need a new key** (§3) |
| 4 | Error text from the API is Turkish in every language | 35 messages in `web/service.js` | new `err.*` keys (§3.3) |
| 5 | Sidebar group titles never translate | `navLabel()` builds `nav.department.<id>`, which does not exist | 1-line code fix, no key needed (§3.4) |
| 6 | RTL is a `dir` attribute and nothing else | 8 physical CSS declarations on 5 lines, 2 arrow literals, letter-spacing on Arabic | CSS + one formatting pass (§4) |
| 7 | `tr-TR` and `en-US` hard-coded in 5 formatters | calendar and finance screens | use `getLanguage()` (§5) |

The headline: **translation drift is not the problem. Missing keys are.** The
dictionary is complete and equal across languages; 282 lines of UI text still bypass
it.

## 2. Key parity (part 1)

### 2.1 Current state

| Language | Keys | Diff vs `en` |
| --- | --- | --- |
| `en` | 283 | — |
| `tr` | 283 | 0 |
| `ar` | 283 | 0 |
| `ru` | 283 | 0 |

`equalKeys()` (`web/i18n.js:1133`) sorts the key lists and compares them. It returns
`true` at `d43e63a`.

Class A drift (a key present in `en` and missing in `ar`/`ru`) is **zero**. Three
things hide that fact from a user:

1. `t()` (`web/i18n.js:1132`) is `dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key`.
   A missing key silently falls back to English, then to the key name. Nothing warns.
2. Values can be key-equal but empty or untranslated. A spot check of `ar` values in
   `docs/analysis/I18N_R1_strings.md` §A found no empty string on the 38 `hs.*` keys,
   but there is **no automated value check at all** — only the key list is guarded.
3. The one test that calls `equalKeys()` is not run by CI (§6).

### 2.2 What is coming, and where it collides

Two open docs PRs propose new keys for the same screens:

| Doc | PR | Head | Keys | Families |
| --- | --- | --- | --- | --- |
| `docs/analysis/I18N_R1_strings.md` | #742 | `c0951f2` | 96 | `hs.*` 38 (already shipped in #714), `filters.*` 24 + `sort.*` 2 for #730, `dash.*` 32 for #732 |
| `docs/analysis/I18N_R2_strings.md` | #757 | `1473972` | 37 | `filter.*` 20 + `sort.*` 5 + `shell.*` 12 |

None of those prefixes exists in the dictionary today (`grep -c '^filter\.'` = 0 on
both spellings). So both docs are pure additions.

**The collision.** #730 is one screen and both docs name its keys:

| Concept | R1 (#742) | R2 (#757) |
| --- | --- | --- |
| title | `filters.title` | `filter.title` |
| apply | `filters.apply` | `filter.apply` |
| clear all | `filters.clearAll` | `filter.clearAll` |
| show count | `filters.showCount` | `filter.showResults` |
| result count | `filters.resultsCount` | `filter.resultCount` |
| price | `filters.price` | `filter.price` |
| min / max | `filters.price.min` / `.max` | `filter.min` / `filter.max` |
| free cancel | `filters.freeCancel` | `filter.freeCancellation` |
| board | `filters.board` + `.ro/.bb/.hb/.fb/.ai` | `filter.board` |
| stars | `filters.stars` | `filter.stars` |
| property type | `filters.propertyType` | `filter.propertyType` |
| amenities | `filters.amenities` + `.amenitiesMore` | `filter.amenities` + `filter.more`/`filter.less` |
| guest rating | `filters.guestRating` | `filter.guestRating` |
| payment terms | `filters.paymentTerms` | `filter.paymentTerms` |
| distance | `filters.distance` + `.distanceFrom` | `filter.distance` |
| empty group | `filters.emptyOption` | `filter.emptyGroup` |

12 suffixes are identical apart from the prefix. `sort.*` is the other half:
R1 has `sort.recommended`, `sort.distance`; R2 has `sort.recommended`,
`sort.priceAsc`, `sort.priceDesc`, `sort.stars`, `sort.distance`. If both land the
dictionary grows by 51 keys for one panel, and every call site has to guess.

**Recommendation (owner decision, not taken here):** keep `filter.*` (singular,
newer doc, shorter) and fold R1's extra *concepts* into it — the five board
sub-keys, nested `filter.price.min/max`, `filter.distanceFrom`, `filter.more/less`.
Drop `filters.*` entirely. Then one doc is amended and the other is closed as
superseded; do not merge both and reconcile later.

**Resolved (2026-11-25) — the recommendation above was not taken.** The decision
task #783 picked the other way: `docs/analysis/I18N-KEYS-1.md` (PR #784) keeps
**`filters.*` (27 keys)** and folds R2's extra *concepts* into it, and its §3 is the
source of truth for the filter-panel key names. So this §2.2 recommendation is
superseded on the prefix only — the collision table, the `sort.*` half and
everything else in this audit stand. Recorded here so the two docs cannot be read
as opposite instructions once both merge.

`hs.*` (38, #714) and `dash.*` (32, #732) do not collide with anything.

## 3. Hard-coded text (part 2)

### 3.1 Numbers

| Metric | Value |
| --- | --- |
| Literal occurrences | 311 |
| Distinct lines | 282 |
| `web/app.js` | 276 |
| `web/service.js` | 35 |
| Top-level units touched | 40 |
| `t("…")` call sites in `web/app.js` | 138 |
| Already keyed verbatim in the TR dictionary | 40 rows, 25 distinct literals |
| Covered by an R1/R2 proposal | 28 rows, 22 distinct literals (25 R1, 3 R2) |
| **Rows that need a new key** | **250 (221 distinct literals)** |

Method: quoted strings of 3+ characters that contain a Turkish-specific letter,
excluding `t("…")` arguments, class names, test ids, API paths and CSS values. The
full list is Appendix A. `web/service.js` has none of the "class name" noise, so its
35 rows are all user-visible messages.

Per screen, the worst offenders in `web/app.js`:

| Unit (top-level function) | Lines | Literals |
| --- | --- | --- |
| `agencies()` | 3394-3667 | 24 |
| `distribution()` | 176-392 | 22 |
| `renderHotelDetail()` | 2717-2930 | 22 |
| `compactProductPanel()` | 1808-1927 | 20 |
| `packageResults()` | 1423-1491 | 16 |
| `renderBookingDetail()` | 1219-1357 | 12 |
| `productTabs()` | 1928-1977 | 12 |
| `renderContractDetail()` | 3187-3283 | 11 |
| module data (nav tables, constants) | 84-175 | 10 |
| `bookingForm()` | 2343-2475 | 10 |

That ordering matters for the work split: **`agencies` + `distribution` alone are 46
literals**, and `distribution` is the DMC rules screen that the pilot demo uses.

### 3.2 Reuse before you add

25 distinct literals are already in the TR dictionary word for word (40 occurrences).
Most of them should just call `t()` with that key; the three `nav.*` entries
(`nav.contract-import`, `nav.agencies`, `nav.account`) are fixed by the §3.4 sidebar
change instead, because they sit in the nav tables that `navLabel()` re-prefixes. The
rest, key first and then every line that repeats the literal:

`nav.contract-import` (:113), `nav.agencies` (:115, :604), `nav.account` (:117),
`columns.actions` (:220, :3418, :3527), `hotel.activate` (:271, :3343, :3500),
`nav.query-log` (:610), `ai.comingSoon` (:852), `hotelbeds.cancelBooking` (:1299),
`search.adults` (:1687), `search.children` (:1688, :1884), `search.sort` (:2151),
`booking.status.approved` (:2470), `booking.status.cancelled` (:2472),
`booking.notes.cancel` (:2584), `columns.publications` (:2853),
`queryLog.from` (:3100).

The other 4 match a key that belongs to a different screen. Reusing them would
translate correctly but tie two screens together:

| Line | Literal | Matched key | Better key |
| --- | --- | --- | --- |
| 241 | `Kapalı` | `ai.state.off` / `integrations.disabled` | `common.off` |
| 1406 | `Tümü` | `queryLog.all` | `common.all` |
| 1426 | `Sonuçlar` (aria-label) | `queryLog.results` | `packages.results` |
| 1439 | `Tümü` | `queryLog.all` | `common.all` |

Add `common.all`, `common.off`, `common.yes`/`common.no` once and use them
everywhere; the dictionary has no generic bucket today.

Three more rows are a *prefix* match that looks re-usable and is not:
`web/app.js:1694`, `:1865`, `:2372` build `"Çocuk " + age + " yaşı"`. They need
`fmt("search.childAge", {age})`, not `search.children` (see §5).

### 3.3 `web/service.js` — every API error is Turkish

`errors` (`web/service.js:3-43`) maps server error codes to Turkish sentences and
`errText()` (`:44`) returns them. 35 messages, zero `t()` calls: a user running the
UI in EN, AR or RU sees the failure in Turkish. Examples: `DISTRIBUTION_RULE_EXISTS`,
`PRICE_CHANGED`, `ALLOTMENT_UNAVAILABLE`, `QUOTE_EXPIRED`.

This is the cheapest visible win for the pilot: the `bookingForm()` copy already
shows one generic sentence for three different codes (`web/app.js:2462`), so the
error text is both untranslated and imprecise. Propose `err.<CODE>` keys, one per
message, and fall back to `err.generic` for unknown codes.

### 3.4 The sidebar bug (code, not keys)

`navLabel(id, fallback)` (`web/app.js:664`) does `const key = "nav." + id;`.
Callers already pass a qualified key:

- `web/app.js:689` → `navLabel(labelKey, label)` where `labelKey = "department." + id`
  (`:688`), so the lookup becomes `nav.department.<id>`
- `web/app.js:694` → `navLabel("department." + id, label)` in the `<summary>`, same
  double prefix

Neither exists in the dictionary, so the fallback (the hard-coded Turkish label from
`navigation()`) is painted in all four languages. Group titles are worse: there is
**no `department.*` key at all** (0 in the dictionary), so every DMC and operator
group header is Turkish even in EN.

Flat items are only half covered. The four nav arrays (`navAgency` `:101`,
`navAdmin` `:108`, `operatorDepartments` `:127`, `dmcDepartments` `:141`) hold
**30 route ids** in the `["id", label]` position; 11 have a `nav.*` key, **19 have
none**: `commercial`, `distribution`, `distribution-pricing`, `dmc-subagencies`,
`finance`, `management`, `my-products`, `operations`, `product-contracts`,
`reservations`, `soon-balance`, `soon-brand`, `soon-flight`, `soon-h2h`, `soon-hr`,
`soon-my-products`, `soon-rebooking`, `soon-tour`, `soon-transfer`. Three more ids
appear only as bare child entries (`ai-center` `:129`, `dmc-approvals` `:146`,
`platform-settings` `:129`), which brings it to 33 ids and 22 without a key. Either
number supports the same fix.

Two separate fixes, both small:

1. `navLabel` should not re-prefix a key that already contains a dot
   (`id.includes(".") ? id : "nav." + id`). This makes the lookup reach
   `department.<id>`, which then has to exist — so it only pays off together with
   fix 2.
2. Add the 20 missing route keys and the `department.*` group keys, or stop passing
   a fallback.

### 3.5 Where the leftovers are, by screen family

| Family | Approx. lines | Notes |
| --- | --- | --- |
| ATLAS / assistant | 441-525 | trigger labels, panel copy; all TR |
| Operator admin nav | 605-624 | `adminNav()` labels |
| Dashboard | 929-1014 | `Yakında` placeholders |
| Bookings + detail | 1064-1397 | columns, notes, timeline |
| Packages panel | 1398-1491 | rules builder, results |
| Search form | 1583-2094 | rooms, dates, nationality |
| Results + cards | 2131-2342 | price labels, policy text |
| Booking form | 2343-2475 | form labels, generic error |
| Hotels + detail | 2600-2930 | rates, calendar, publications |
| Markets / currencies / agencies | 3284-3667 | heaviest file: 24 in `agencies()` alone |

## 4. RTL (part 3)

### 4.1 What works

`setLanguage()` (`web/i18n.js:1095`) sets `documentElement.lang` and
`documentElement.dir = "rtl"` for `ar`, `ltr` otherwise. Persistence and the
per-user preference are covered by the server tests (§8). `Intl` formatters in
`web/app.js:1164`, `:1193` and `web/ai-center.js:112-113` pass `getLanguage()`, so
dates and money follow AR — with the exceptions in §5.

### 4.2 What breaks

`web/styles.css` is a single minified line, so all of this is one file:

| Rule | Value | Problem in `dir=rtl` |
| --- | --- | --- |
| `.sidebar` | `border-right: 1px solid` | border stays on the visual right; should be `border-inline-end` |
| `.sidebar button` | `text-align: left` | text hugs the wrong edge; use `start` |
| `.sidebar button.active, .sidebar button:hover` | `border-left: 3px solid var(--red)` | active marker on the wrong side; use `border-inline-start` |
| `.sidebar` (mobile, ≤850px) | `position: fixed; left: 0; box-shadow: 20px 0 60px` | drawer opens from the left with a right-facing shadow; must use `inset-inline-start` and a mirrored shadow |
| `.list th, .list td` | `text-align: left` | every data table reads from the wrong edge |
| `.notice` | `border-left: 3px solid` | callout bar on the wrong side |
| `.ai-chat-drawer` | `border-left: 1px solid` + `box-shadow: -1px 0 12px …` | ATLAS drawer edge and shadow are on the wrong side |
| `.topbar` | `url("./assets/header-unified.svg") left center` | brand artwork pinned left, not mirrored |
| `.eyebrow` | `letter-spacing: 2.5px` | letter-spacing breaks Arabic cursive joining; must be `0` for `[lang="ar"]` |

There is no `text-transform: uppercase` in `styles.css` at this base, so that
classic RTL trap does not apply here — but `web/` has no `[dir="rtl"]` block at
all, so nothing above is currently neutralised.

Two literals also carry direction:

- `web/app.js:1171` joins booking status history with `" → "`; in RTL the arrow
  should be `" ← "`.
- `web/app.js:1751` `"Havalimanı: [kalkış → varış]"` is hard-coded TR with a literal
  arrow (also in the Appendix).

### 4.3 Checks to add

1. `document.documentElement.dir === "rtl"` after `setLanguage("ar")` — cheap
   assertion, no browser needed.
2. One screenshot per language of the sidebar and one data table, from
   `tests/e2e/ui-shots.e2e.mjs`, which already loops over languages.
3. A CSS assertion: no `border-left`/`border-right`/`text-align: left` in a new
   `[dir="rtl"]` block, i.e. migrate the rules in §4.2 to logical properties.

## 5. Formatting and interpolation (part 3, continued)

| Location | Code | Effect |
| --- | --- | --- |
| `web/app.js:1510`, `:1540`, `:1550` | `toLocaleDateString("tr-TR", …)` | calendar month and day names are Turkish in EN/AR/RU |
| `web/finance.js:22` | `toLocaleString('en-US', …) + ' ' + currency` | English number grouping and a non-breaking space missing |
| `web/finance.js:57` | `toLocaleDateString('en-GB')` | English date format in every language |

Two further `"tr-TR"` uses (`web/app.js:1601`, `:1602`) are `toLocaleLowerCase`
calls for the saved-search matcher. They are not display formatters, but they do
case-fold with Turkish rules (`I` ↔ `ı`), so a saved query typed in Latin case stops
matching for an EN user. Lower priority than the five above.

Interpolation: the dictionary has exactly **one** key with a placeholder —
`hotelbeds.confirmCancellation` (`{fee}`), replaced manually by the caller. `t()`
does no substitution, so any of the 221 new keys from Appendix A that carry `{n}`,
`{shown}`/`{total}` or `{x}` will render the braces literally unless the caller
replaces them. R2 §4 already asks for `fmt(key, vars)`; this audit confirms it is a
prerequisite, not a nicety.

Plurals: there is no plural support. Turkish has no plural after a number, English
does, Arabic has dual, Russian has three forms. `filter.showResults`
(`{n} sonucu göster` / `Show {n} results`) is correct for TR and EN by luck; a RU
value needs `результат/результата/результатов`. Do not add number-bearing keys
before `fmt` gains a plural rule, or expect the same fix twice.

## 6. Why drift stays invisible (CI gap)

`equalKeys()` is called from exactly one place:

```
tests/e2e/ai-center-grid.e2e.mjs:53-54
  const { setLanguage, equalKeys } = await import('/i18n.js');
  if (!equalKeys()) throw new Error('Translation dictionaries differ');
```

`.github/workflows/bed4book-web-ui.yml` runs six e2e files (lines 127-148):
`admin-login`, `header-scroll-stability`, `mobile-audit`, `packages-search`,
`compact-five-tabs`, `ui-shots`. `ai-center-grid.e2e.mjs` and
`tests/e2e/dmc-i18n.e2e.mjs` are **not** in that list, so the only parity guard in
the repo never executes in CI.

Fix, one line: add `node tests/e2e/ai-center-grid.e2e.mjs` to the workflow, or
move the `equalKeys()` assertion into a `node --test` file under `tests/web/`
(which the same workflow's path filter already covers). Either way it must run on
every `web/**` change.

## 7. Order of work for Claude-PC

| Priority | Slice | Skill | Why first |
| --- | --- | --- | --- |
| P1 | Add `common.*`, `err.*` (35) and the 221 distinct missing keys from Appendix A; call `t()` at each site | mechanical, high volume | the pilot UI is read in EN/AR/RU by people who do not read Turkish |
| P1 | `navLabel` dot fix (`web/app.js:664`) + 22 route keys + `department.*` group keys | 2 lines + keys | group titles are the first thing on screen and are 100% Turkish today |
| P2 | `fmt(key, vars)` + plural rule (one/other; ar dual; ru three) | small module | every count label depends on it |
| P2 | Replace `tr-TR`/`en-US`/`en-GB` with `getLanguage()` in 5 places | 5 edits | calendar and finance are wrong in 3 of 4 languages |
| P3 | RTL: logical properties in `styles.css`, mirrored arrow, mirrored header art | CSS | AR is unreadable on tables and the drawer; pilot needs AR screenshots |
| P3 | Wire `equalKeys()` into CI | 1 workflow line | prevents the whole class from returning |

Do **not** renumber or rename existing keys in the same pass: the 12 `nav.*` keys and
the 25 reused literals are already correct and a rename breaks `web/` call sites
silently (`t()` falls back to the key name).

## 8. Spec and test mapping

| Spec | Line | Clause |
| --- | --- | --- |
| §S1.8 Değişmez ürün sahibi kuralları ve dil | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:104` | interface language is en/tr/ar/ru |
| §S1.24 search rules | same file, `:296` | search field labels and rules |

Existing tests that cover this area at `d43e63a`:

| Test | ID | Evidence |
| --- | --- | --- |
| `tests/server/language.test.ts:5` | J20 | profile languages are only en/tr/ar/ru |
| `tests/server/user-language.integration.test.ts:41,46,63,75` | S1-072a-d | auth required, persisted per user, only the four languages, no cross-tenant write (mutation M80) |
| `tests/e2e/ui-shots.e2e.mjs` | S1-072 UI | screenshots per language, run by CI |
| `tests/e2e/ai-center-grid.e2e.mjs:53-54` | — | `equalKeys()` parity guard, **not run by CI** |
| `tests/e2e/dmc-i18n.e2e.mjs` | — | DMC screen strings, **not run by CI** |

Gaps with no test at base: key value quality (empty or English copy in `ar`/`ru`),
`dir="rtl"` assertion, RTL layout, plural forms, error-code translation.

## 9. How to re-derive the numbers

```bash
# dictionaries + parity
export PATH=/home/kosker/r2/externals/node24/bin:$PATH
node -e 'import("./web/i18n.js").then(m=>console.log(m.equalKeys()))'

# hard-coded literals (same filter as Appendix A -> 311 rows, 282 lines)
python3 - <<'PY'
import re
TR = set('çğıöşüÇĞİÖŞÜ')
rows = 0
lines = set()
for f in ("web/app.js", "web/service.js"):
    for i, line in enumerate(open(f, encoding="utf-8"), 1):
        line = re.sub(r'\bt\(\s*"[^"]*"\s*\)', "", line)   # skip t() arguments
        for m in re.finditer(r'"([^"\n\\]{2,120})"', line):
            s = m.group(1)
            if not any(c in TR for c in s):
                continue
            if re.fullmatch(r"[a-z0-9_.\-/{}]+", s):        # keys, classes, ids
                continue
            if s.startswith("http") or ("/" in s and " " not in s):
                continue
            rows += 1
            lines.add((f, i))
print(rows, len(lines))
PY
```

Appendix A is generated by that scan, then annotated with the enclosing top-level
function and any existing dictionary key. The snippet prints `311 282`, which is the
count quoted in §1 and §3.

## Appendix A — hard-coded literal inventory (311 rows)

Columns: `file:line`, the literal, the enclosing unit, the key whose TR value is
**exactly** this string, and the R1/R2 proposal that covers it. `—` in the key column
means the literal has no dictionary key yet (271 rows); 250 of those also have no
R1/R2 proposal, so they need a new key. Of the rest, 40 rows reuse an existing key and
28 rows are already covered by a proposal (7 rows qualify as both). Rows are
occurrences, not lines: a line that repeats a literal (e.g. `web/app.js:1939`)
appears once per occurrence.

| file:line | literal | unit | existing key | R1/R2 |
| --- | --- | --- | --- | --- |
| `web/app.js:75` | Sistem yöneticisi | (module: nav + consts) | — | — |
| `web/app.js:113` | Sözleşme yükle | (module: nav + consts) | `nav.contract-import` | — |
| `web/app.js:115` | Acenteler ve kullanıcılar | (module: nav + consts) | `nav.agencies` | — |
| `web/app.js:117` | Hesabım | (module: nav + consts) | `nav.account` | R2 `shell.profile` |
| `web/app.js:118` | Transfer · Yakında | (module: nav + consts) | — | — |
| `web/app.js:119` | Tur · Yakında | (module: nav + consts) | — | — |
| `web/app.js:120` | Uçak · Yakında | (module: nav + consts) | — | — |
| `web/app.js:123` | Rebooking · Yakında | (module: nav + consts) | — | — |
| `web/app.js:124` | Entegrasyonlar / H2H · Yakında | (module: nav + consts) | — | — |
| `web/app.js:125` | Platform markası · Yakında | (module: nav + consts) | — | — |
| `web/app.js:196` | Nasıl çalışır? | distribution() | — | — |
| `web/app.js:213` | Satıcı DMC | distribution() | — | — |
| `web/app.js:214` | Alıcı | distribution() | — | — |
| `web/app.js:217` | Platform kârı % | distribution() | — | — |
| `web/app.js:220` | İşlem | distribution() | `columns.actions` | — |
| `web/app.js:239` | Tüm DMC'ler | distribution() | — | — |
| `web/app.js:240` | Tüm oteller | distribution() | — | — |
| `web/app.js:241` | Açık | distribution() | `ai.state.off`, `integrations.disabled` | R2 `shell.themeLight` |
| `web/app.js:241` | Kapalı | distribution() | `ai.state.off`, `integrations.disabled` | R2 `shell.themeLight` |
| `web/app.js:252` | Silmek için tekrar basın | distribution() | — | — |
| `web/app.js:271` | Pasifleştir | distribution() | `hotel.activate` | — |
| `web/app.js:271` | Etkinleştir | distribution() | `hotel.activate` | — |
| `web/app.js:277` | Kapalı yap | distribution() | — | — |
| `web/app.js:277` | Açık yap | distribution() | — | — |
| `web/app.js:296` | Dağıtım kuralları ( | distribution() | — | — |
| `web/app.js:318` | Açık (satışa aç) | distribution() | — | — |
| `web/app.js:319` | Kapalı (satışa kapat) | distribution() | — | — |
| `web/app.js:355` | Satıcı DMC | distribution() | — | — |
| `web/app.js:356` | Alıcı DMC | distribution() | — | — |
| `web/app.js:359` | Platform kârı (%) | distribution() | — | — |
| `web/app.js:360` | Not (isteğe bağlı) | distribution() | — | — |
| `web/app.js:362` | Kuralı kaydet | distribution() | — | — |
| `web/app.js:397` |  envanter günü | hotelDeleteReason() | — | — |
| `web/app.js:398` |  yayın | hotelDeleteReason() | — | — |
| `web/app.js:406` | Otel silinemez, önce kaldırın:  | hotelDeleteReason() | — | — |
| `web/app.js:414` | Oturum sona erdi. Yeniden giriş yapın. | fail() | — | — |
| `web/app.js:604` | Acenteler ve kullanıcılar | departments() | `nav.agencies` | — |
| `web/app.js:609` | Şirket bilgileri | adminNav() | — | — |
| `web/app.js:610` | Sorgu kayıtları | adminNav() | `nav.query-log` | — |
| `web/app.js:615` | Pazar yeri dağıtımı | adminNav() | — | — |
| `web/app.js:621` | Kredi onayları | adminNav() | — | — |
| `web/app.js:800` | Veri yüklenemedi. | go() | — | — |
| `web/app.js:807` | Şirket unvanı | platformSettings() | — | — |
| `web/app.js:810` | Vergi numarası | platformSettings() | — | — |
| `web/app.js:836` | Şirket bilgileri kaydedildi. | platformSettings() | — | — |
| `web/app.js:841` | Şirket bilgileri | platformSettings() | — | — |
| `web/app.js:850` | Bu modül için kullanılabilir API veya tamamlanmış arayüz henüz bulunmuyor. | soon() | — | — |
| `web/app.js:852` | Yakında | soon() | `ai.comingSoon` | — |
| `web/app.js:895` | Mevcut şifre | account() | — | — |
| `web/app.js:896` | Yeni şifre (en az 12 karakter) | account() | — | — |
| `web/app.js:897` | Şifreyi değiştir | account() | — | — |
| `web/app.js:903` | Yeni şifre en az 12 karakter olmalı. | account() | — | — |
| `web/app.js:911` | Şifre değiştirildi. Yeniden giriş yapın. | account() | — | — |
| `web/app.js:916` | Hesap güvenliği | account() | — | — |
| `web/app.js:1094` | Rezervasyon kayıtları | bookings() | — | — |
| `web/app.js:1097` | Henüz rezervasyon yok. | bookings() | — | — |
| `web/app.js:1244` |  yetişkin,  | renderBookingDetail() | — | — |
| `web/app.js:1246` |  çocuk | renderBookingDetail() | — | — |
| `web/app.js:1248` |  yaş) | renderBookingDetail() | — | — |
| `web/app.js:1275` |  · Ödeme:  | renderBookingDetail() | — | — |
| `web/app.js:1291` | Taslağı gönder | renderBookingDetail() | — | — |
| `web/app.js:1299` | İptal et | renderBookingDetail() | `hotelbeds.cancelBooking` | — |
| `web/app.js:1312` | Durumu güncelle | renderBookingDetail() | — | — |
| `web/app.js:1316` |  olarak değiştirilsin mi? | renderBookingDetail() | — | — |
| `web/app.js:1330` | Proforma yeniden düzenle | renderBookingDetail() | — | — |
| `web/app.js:1336` | Proforma yeniden düzenlendi. | renderBookingDetail() | — | — |
| `web/app.js:1345` | Rezervasyon detayı | renderBookingDetail() | — | — |
| `web/app.js:1351` | Listeye dön | renderBookingDetail() | — | — |
| `web/app.js:1406` | Tümü | selectBox() | `queryLog.all` | R1 `hs.all` |
| `web/app.js:1406` | Seçin | selectBox() | `queryLog.all` | R1 `hs.all` |
| `web/app.js:1426` | Sonuçlar | packageResults() | `queryLog.results` | — |
| `web/app.js:1432` | Fiyat aralığı | packageResults() | — | R1 `filters.price` |
| `web/app.js:1439` | Tümü | packageResults() | `queryLog.all` | R1 `hs.all` |
| `web/app.js:1444` | Fiyat aralığı | packageResults() | — | R1 `filters.price` |
| `web/app.js:1445` | Yıldız | packageResults() | — | R1 `filters.stars` |
| `web/app.js:1446` | İptal koşulu | packageResults() | — | — |
| `web/app.js:1455` | Sonuçlar arama sonrası burada aşağı doğru açılır | packageResults() | — | — |
| `web/app.js:1459` | Sırala | packageResults() | — | — |
| `web/app.js:1463` | Sırala | packageResults() | — | — |
| `web/app.js:1470` | [otel görseli] | packageResults() | — | — |
| `web/app.js:1473` | [Otel adı] | packageResults() | — | — |
| `web/app.js:1474` | [bölge] · [konsept] · [oda tipi] | packageResults() | — | — |
| `web/app.js:1475` | Uçuş + otel + transfer · [iptal koşulu] | packageResults() | — | — |
| `web/app.js:1482` | Seç | packageResults() | — | — |
| `web/app.js:1484` | Seçilecek paket yok | packageResults() | — | — |
| `web/app.js:1485` | Paket fiyatı | packageResults() | — | — |
| `web/app.js:1494` | Giriş – Çıkış seçin | bed4bookDateRange() | — | — |
| `web/app.js:1501` | Giriş ve çıkış tarihleri | bed4bookDateRange() | — | — |
| `web/app.js:1528` | Önceki ay | bed4bookDateRange() | — | — |
| `web/app.js:1534` | Çıkış tarihini seçin | bed4bookDateRange() | — | — |
| `web/app.js:1534` | Giriş tarihini seçin | bed4bookDateRange() | — | — |
| `web/app.js:1542` | Ça | bed4bookDateRange() | — | — |
| `web/app.js:1592` | Önceki aramalar | attachSearchSuggestions() | — | — |
| `web/app.js:1637` | İkamet ülkesi | residenceCountryField() | — | — |
| `web/app.js:1643` | İki harfli ISO ülke kodu | residenceCountryField() | — | — |
| `web/app.js:1687` | Yetişkin | stayRoomPicker() | `search.adults` | — |
| `web/app.js:1688` | Çocuk | stayRoomPicker() | `search.children` | — |
| `web/app.js:1694` | Çocuk  | stayRoomPicker() | `search.children` | — |
| `web/app.js:1694` |  yaşı | stayRoomPicker() | `search.children` | — |
| `web/app.js:1699` | Yaş seçin | stayRoomPicker() | — | — |
| `web/app.js:1709` | Kaldır | stayRoomPicker() | — | — |
| `web/app.js:1726` |  yetişkin ·  | stayRoomPicker() | — | — |
| `web/app.js:1726` |  çocuk | stayRoomPicker() | — | — |
| `web/app.js:1747` | Seçili uçuş | packagesPanel() | — | — |
| `web/app.js:1757` | Uçuşu değiştir | packagesPanel() | — | — |
| `web/app.js:1759` | Seçili uçuş yok. Uçuş listesi uydurulmaz. | packagesPanel() | — | — |
| `web/app.js:1765` | Bölge / Otel | packagesPanel() | — | — |
| `web/app.js:1767` | Giriş – Çıkış | packagesPanel() | — | R1 `hs.dates` |
| `web/app.js:1769` | Uçuş tarihlerinden | packagesPanel() | — | — |
| `web/app.js:1795` | Paket arama servisi bağlı değil. Sonuç uydurulmaz. | packagesPanel() | — | — |
| `web/app.js:1818` | Uçuş tipi | compactProductPanel() | — | — |
| `web/app.js:1819` | Gidiş-dönüş | compactProductPanel() | — | — |
| `web/app.js:1819` | Tek yön | compactProductPanel() | — | — |
| `web/app.js:1860` |  yetişkin ·  | compactProductPanel() | — | — |
| `web/app.js:1860` |  çocuk | compactProductPanel() | — | — |
| `web/app.js:1865` | Çocuk  | compactProductPanel() | `search.children` | — |
| `web/app.js:1865` |  yaşı | compactProductPanel() | `search.children` | — |
| `web/app.js:1869` | Yaş seçin | compactProductPanel() | — | — |
| `web/app.js:1884` | Yetişkin | compactProductPanel() | `search.children` | — |
| `web/app.js:1884` | Çocuk | compactProductPanel() | `search.children` | — |
| `web/app.js:1897` | Araç tipi | compactProductPanel() | — | — |
| `web/app.js:1897` | Minibüs | compactProductPanel() | — | — |
| `web/app.js:1897` | Tek yön | compactProductPanel() | — | — |
| `web/app.js:1897` | Gidiş-dönüş | compactProductPanel() | — | — |
| `web/app.js:1899` | Özel | compactProductPanel() | — | R1 `dash.period.custom` |
| `web/app.js:1899` | Türkçe | compactProductPanel() | — | R1 `dash.period.custom` |
| `web/app.js:1900` | Aktarmasız | compactProductPanel() | — | — |
| `web/app.js:1905` | : Tümü | compactProductPanel() | — | — |
| `web/app.js:1920` |  araması için bağlı servis bulunmuyor. Sonuç uydurulmaz. | compactProductPanel() | — | — |
| `web/app.js:1923` |  arama servisi henüz bağlı değil. Sonuç uydurulmaz. | compactProductPanel() | — | — |
| `web/app.js:1932` | Ürün türü | productTabs() | — | — |
| `web/app.js:1937` | Alış noktası | productTabs() | — | — |
| `web/app.js:1937` | Bırakış noktası | productTabs() | — | — |
| `web/app.js:1938` | Bölge / Tur | productTabs() | — | — |
| `web/app.js:1938` | Katılımcı | productTabs() | — | — |
| `web/app.js:1939` | Uçuşlar | productTabs() | — | — |
| `web/app.js:1939` | Uçuşlar | productTabs() | — | — |
| `web/app.js:1939` | Kalkış | productTabs() | — | — |
| `web/app.js:1939` | Varış | productTabs() | — | — |
| `web/app.js:1939` | Gidiş | productTabs() | — | — |
| `web/app.js:1939` | Dönüş | productTabs() | — | — |
| `web/app.js:1956` | Bu ürünün arama ekranı sonraki adımda. Kayıtlı veri yok. | productTabs() | — | — |
| `web/app.js:1982` | Lokasyon / otel adı (sonuçlarda filtrelenir) | search() | — | — |
| `web/app.js:1988` | Giriş – Çıkış | search() | — | R1 `hs.dates` |
| `web/app.js:2029` | Konaklama 1–60 gece olmalı; tarih geçmişte olamaz. | search() | — | R1 `hs.err.stay` |
| `web/app.js:2040` | Her odada en az bir yetişkin olmalı; oda kapasitesi ve çocuk yaşlarını kontrol edin. | search() | — | R1 `hs.err.rooms` |
| `web/app.js:2043` | Ailenin tamamı için iki harfli tek milliyet kodu girin. | search() | — | R1 `hs.err.nat` |
| `web/app.js:2068` | Gerçek müsaitlik sorgulanıyor… | search() | — | R1 `hs.searching` |
| `web/app.js:2080` | Arama başarısız. | search() | — | R1 `hs.failed` |
| `web/app.js:2100` | Ailenin milliyeti (ISO ülke kodu) | renderNats() | — | R1 `hs.natLabel` |
| `web/app.js:2148` | Otel adı | renderOffers() | — | R1 `hs.sort.name` |
| `web/app.js:2151` | Sıralama | renderOffers() | `search.sort` | R1 `hs.sort` |
| `web/app.js:2195` | Daha fazla göster | renderOffers() | — | R1 `hs.more` |
| `web/app.js:2235` | Bu koşullarda sonuç bulunamadı. | renderOffers() | — | R1 `hs.empty` |
| `web/app.js:2245` | Belirtilmemiş | renderOffers() | — | R1 `hs.unspecified` |
| `web/app.js:2262` |  yetişkin ·  | renderOffers() | — | — |
| `web/app.js:2264` |  çocuk | renderOffers() | — | — |
| `web/app.js:2277` | Ödeme:  | renderOffers() | — | — |
| `web/app.js:2283` | Teklif detayı | renderOffers() | — | R1 `hs.detail` |
| `web/app.js:2308` | Belirtilmemiş | policy() | — | R1 `hs.unspecified` |
| `web/app.js:2321` | İptal ve ödeme koşulları:  | offerDetail() | — | — |
| `web/app.js:2333` |  (tüm odalar) | offerDetail() | — | — |
| `web/app.js:2333` |  (oda başı) | offerDetail() | — | — |
| `web/app.js:2338` | Rezervasyona geç | offerDetail() | — | — |
| `web/app.js:2339` | Aramaya dön | offerDetail() | — | — |
| `web/app.js:2341` | Teklif ayrıntıları | offerDetail() | — | — |
| `web/app.js:2372` | Yetişkin  | bookingForm() | `search.children` | — |
| `web/app.js:2372` | Çocuk  | bookingForm() | `search.children` | — |
| `web/app.js:2387` | Rezervasyonu oluştur | bookingForm() | — | — |
| `web/app.js:2393` | Taslak oluştur | bookingForm() | — | — |
| `web/app.js:2404` | Diğer misafirler | bookingForm() | — | — |
| `web/app.js:2435` | Aile milliyeti aramada seçilen milliyetle aynı olmalı. | bookingForm() | — | — |
| `web/app.js:2449` | Rezervasyon isteği alındı. | bookingForm() | — | — |
| `web/app.js:2459` | Fiyat veya kontenjan değişti. Lütfen yeniden arama yapın. | bookingForm() | — | — |
| `web/app.js:2470` | Onaylandı | statusTR() | `booking.status.approved` | — |
| `web/app.js:2472` | İptal edildi | statusTR() | `booking.status.cancelled` | — |
| `web/app.js:2584` | Vazgeç | askInline() | `booking.notes.cancel` | — |
| `web/app.js:2651` | Yönet | hotels() | — | — |
| `web/app.js:2657` | Otel silinsin mi? Yalnızca boş ve taslak/pasif otel silinebilir. | hotels() | — | — |
| `web/app.js:2696` | Yeni otel oluştur | hotels() | — | — |
| `web/app.js:2700` | Otel adı | hotels() | — | R1 `hs.sort.name` |
| `web/app.js:2720` | Otellere dön | renderHotelDetail() | — | — |
| `web/app.js:2723` | Otel bilgilerini düzenle | renderHotelDetail() | — | — |
| `web/app.js:2727` | Otel adı | renderHotelDetail() | — | R1 `hs.sort.name` |
| `web/app.js:2763` |  yetişkin /  | renderHotelDetail() | — | — |
| `web/app.js:2765` |  çocuk | renderHotelDetail() | — | — |
| `web/app.js:2770` | Odayı düzenle | renderHotelDetail() | — | — |
| `web/app.js:2775` | Oda düzenle | renderHotelDetail() | — | — |
| `web/app.js:2779` | Oda adı | renderHotelDetail() | — | — |
| `web/app.js:2780` | Yetişkin kapasitesi | renderHotelDetail() | — | — |
| `web/app.js:2782` | Çocuk kapasitesi | renderHotelDetail() | — | — |
| `web/app.js:2812` | Oda silinsin mi? Yalnızca fiyat planı olmayan oda silinebilir. | renderHotelDetail() | — | — |
| `web/app.js:2827` | Fiyat planı ekle | renderHotelDetail() | — | — |
| `web/app.js:2853` | Yayınlar | renderHotelDetail() | `columns.publications` | — |
| `web/app.js:2859` | Düzenle | renderHotelDetail() | — | — |
| `web/app.js:2868` | Fiyat planı silinsin mi? Yalnızca rezervasyonu olmayan plan silinebilir. | renderHotelDetail() | — | — |
| `web/app.js:2881` | Fiyat planı ·  | renderHotelDetail() | — | — |
| `web/app.js:2891` | Oda adı | renderHotelDetail() | — | — |
| `web/app.js:2892` | Açıklama | renderHotelDetail() | — | — |
| `web/app.js:2893` | Yetişkin kapasitesi | renderHotelDetail() | — | — |
| `web/app.js:2894` | Çocuk kapasitesi | renderHotelDetail() | — | — |
| `web/app.js:2910` | Kontrat yönetimi | renderHotelDetail() | — | — |
| `web/app.js:2925` | Satıcı tüzel kişi | renderHotelDetail() | — | — |
| `web/app.js:2952` | Koşullar eksik – yayınlanamaz | termsText() | — | — |
| `web/app.js:2956` | Girişe  | termsText() | — | — |
| `web/app.js:2958` |  gün kalana kadar ücretsiz iptal, sonrasında  | termsText() | — | — |
| `web/app.js:2962` | . Ödeme: girişten  | termsText() | — | — |
| `web/app.js:2964` |  gün önce. | termsText() | — | — |
| `web/app.js:2969` | Ücretsiz iptal günü | termsFields() | — | — |
| `web/app.js:2971` | İptal cezası türü | termsFields() | — | — |
| `web/app.js:2975` | Yüzde | termsFields() | — | — |
| `web/app.js:2979` | İptal cezası değeri | termsFields() | — | — |
| `web/app.js:2981` | No-show cezası türü | termsFields() | — | — |
| `web/app.js:2985` | Yüzde | termsFields() | — | — |
| `web/app.js:2990` | No-show cezası değeri | termsFields() | — | — |
| `web/app.js:2996` | Ödeme vadesi (girişten kaç gün önce) | termsFields() | — | — |
| `web/app.js:3027` | Otele dön | ratePlanCreate() | — | — |
| `web/app.js:3032` | Yeni fiyat planı ·  | ratePlanCreate() | — | — |
| `web/app.js:3052` | Otele dön | ratePlanEdit() | — | — |
| `web/app.js:3055` | Fiyat planı düzenle | ratePlanEdit() | — | — |
| `web/app.js:3064` | Hayır | ratePlanEdit() | — | — |
| `web/app.js:3077` | Otele dön | rateCalendar() | — | — |
| `web/app.js:3096` | Tarih aralığı güncelle | rateCalendar() | — | — |
| `web/app.js:3100` | Başlangıç | rateCalendar() | `queryLog.from` | — |
| `web/app.js:3101` | Bitiş (dahil) | rateCalendar() | — | — |
| `web/app.js:3112` | Otele dön | publicationEditor() | — | — |
| `web/app.js:3126` | Yayını kapat | publicationEditor() | — | — |
| `web/app.js:3126` | Yayını aç | publicationEditor() | — | — |
| `web/app.js:3127` | Yayın durumu değiştirilsin mi? | publicationEditor() | — | — |
| `web/app.js:3138` | Yayın silinsin mi? | publicationEditor() | — | — |
| `web/app.js:3160` | Acenteye yayınla | publicationEditor() | — | — |
| `web/app.js:3169` | Markup türü | publicationEditor() | — | — |
| `web/app.js:3170` | Yüzde | publicationEditor() | — | — |
| `web/app.js:3173` | Markup değeri | publicationEditor() | — | — |
| `web/app.js:3192` | Kontrat detayı | renderContractDetail() | — | — |
| `web/app.js:3197` | Milliyet kuralı | renderContractDetail() | — | — |
| `web/app.js:3209` | Kuralı sil | renderContractDetail() | — | — |
| `web/app.js:3210` | Milliyet kuralı silinsin mi? | renderContractDetail() | — | — |
| `web/app.js:3222` | Kontrat düzenle | renderContractDetail() | — | — |
| `web/app.js:3228` | Satıcı tüzel kişi | renderContractDetail() | — | — |
| `web/app.js:3250` | Milliyet kuralı ekle | renderContractDetail() | — | — |
| `web/app.js:3256` | Hariç tut | renderContractDetail() | — | — |
| `web/app.js:3258` | Ülke kodu (ISO 2) | renderContractDetail() | — | — |
| `web/app.js:3266` | Pazar grubu kuralı ekle | renderContractDetail() | — | — |
| `web/app.js:3272` | Hariç tut | renderContractDetail() | — | — |
| `web/app.js:3289` |  · ülkeleri düzenle | markets() | — | — |
| `web/app.js:3294` | Ülke kodları (virgülle) | markets() | — | — |
| `web/app.js:3318` | Ülke kodları (virgülle) | markets() | — | — |
| `web/app.js:3343` | Pasifleştir | currencies() | `hotel.activate` | — |
| `web/app.js:3343` | Etkinleştir | currencies() | `hotel.activate` | — |
| `web/app.js:3344` | Para birimi durumu değiştirilsin mi? | currencies() | — | — |
| `web/app.js:3357` | Güncel kurlar | currencies() | — | — |
| `web/app.js:3418` | Tür | agencies() | `columns.actions` | — |
| `web/app.js:3418` | Bağlı olduğu DMC | agencies() | `columns.actions` | — |
| `web/app.js:3418` | İşlem | agencies() | `columns.actions` | — |
| `web/app.js:3426` | DMC atanmamış | agencies() | — | — |
| `web/app.js:3432` | Düzenle | agencies() | — | — |
| `web/app.js:3436` | Acente düzenle | agencies() | — | — |
| `web/app.js:3445` | Hayır | agencies() | — | — |
| `web/app.js:3454` | Pazar yeri DMC kârı (%) | agencies() | — | — |
| `web/app.js:3470` | Bağlı olduğu DMC | agencies() | — | — |
| `web/app.js:3500` | Pasifleştir | agencies() | `hotel.activate` | — |
| `web/app.js:3500` | Etkinleştir | agencies() | `hotel.activate` | — |
| `web/app.js:3527` | İşlem | agencies() | `columns.actions` | — |
| `web/app.js:3541` | Düzenle | agencies() | — | — |
| `web/app.js:3545` | Kullanıcı düzenle | agencies() | — | — |
| `web/app.js:3554` | Hayır | agencies() | — | — |
| `web/app.js:3582` | Kullanıcılar ( | agencies() | — | — |
| `web/app.js:3587` | Acente adı | agencies() | — | — |
| `web/app.js:3589` | Acente türü | agencies() | — | — |
| `web/app.js:3600` | Bağlı olduğu DMC | agencies() | — | — |
| `web/app.js:3610` | Acente oluştur | agencies() | — | — |
| `web/app.js:3631` | Şifre (en az 12 karakter) | agencies() | — | — |
| `web/app.js:3650` | Kullanıcı oluştur | agencies() | — | — |
| `web/app.js:3657` | Bu rol için acente seçin. | agencies() | — | — |
| `web/app.js:3665` | Yeni kullanıcı | agencies() | — | — |
| `web/service.js:5` | Bu satıcı, alıcı ve otel için zaten bir kural var. Mevcut kuralı düzenleyin. | (module) | — | — |
| `web/service.js:6` | Kural bilgileri geçersiz. | (module) | — | — |
| `web/service.js:7` | Satıcı bir DMC olmalıdır. | (module) | — | — |
| `web/service.js:8` | Alıcı bir DMC olmalıdır. | (module) | — | — |
| `web/service.js:9` | Satıcı ve alıcı aynı DMC olamaz. | (module) | — | — |
| `web/service.js:10` | Seçilen otel satıcı DMC'ye ait değil. | (module) | — | — |
| `web/service.js:11` | E-posta veya şifre hatalı. | (module) | — | — |
| `web/service.js:13` | Çok fazla giriş denemesi. Daha sonra tekrar deneyin. | (module) | — | — |
| `web/service.js:15` | Gönderilen bilgiler geçersiz. | (module) | — | — |
| `web/service.js:16` | Fiyat değişti. Yeni arama yapın. | (module) | — | — |
| `web/service.js:17` | Kontenjan tükendi. Yeni arama yapın. | (module) | — | — |
| `web/service.js:18` | Güncel döviz kuru bulunamadı. | (module) | — | — |
| `web/service.js:19` | Ödeme para birimi desteklenmiyor. | (module) | — | — |
| `web/service.js:21` | Mevcut şifre hatalı. | (module) | — | — |
| `web/service.js:22` | Şifre en az 12 karakter olmalı. | (module) | — | — |
| `web/service.js:23` | Teklif süresi doldu. Yeniden arayın. | (module) | — | — |
| `web/service.js:24` | Misafir sayısı arama koşullarıyla eşleşmiyor. | (module) | — | — |
| `web/service.js:26` | Ana misafirin milliyeti aile milliyetiyle eşleşmiyor. | (module) | — | — |
| `web/service.js:28` | Bu durum değişikliği yapılamaz. | (module) | — | — |
| `web/service.js:30` | Voucher yalnızca onaylı rezervasyonda alınabilir. | (module) | — | — |
| `web/service.js:31` | Bu ürün acentenize açık değil. | (module) | — | — |
| `web/service.js:32` | Rezervasyon bulunamadı. | (module) | — | — |
| `web/service.js:33` | İşlem anahtarı eksik. | (module) | — | — |
| `web/service.js:34` | Teklif geçersiz. | (module) | — | — |
| `web/service.js:35` | Oda kapasitesi aşıldı. | (module) | — | — |
| `web/service.js:36` | Aile için tek milliyet girilmelidir. | (module) | — | — |
| `web/service.js:37` | Kontrat artık geçerli değil. | (module) | — | — |
| `web/service.js:38` | Aile milliyeti bu kontrata uygun değil. | (module) | — | — |
| `web/service.js:39` | Kontenjan mevcut rezervasyonlardan düşük olamaz. | (module) | — | — |
| `web/service.js:40` | Yayın bilgileri geçersiz. | (module) | — | — |
| `web/service.js:41` | Oda bilgileri geçersiz. | (module) | — | — |
| `web/service.js:42` | Fiyat planı bilgileri geçersiz. | (module) | — | — |
| `web/service.js:55` | İşlem başarısız:  | (module) | — | — |
| `web/service.js:85` | Bağlantı hatası | (module) | — | — |
| `web/service.js:126` | Rol doğrulaması başarısız | (module) | — | — |
