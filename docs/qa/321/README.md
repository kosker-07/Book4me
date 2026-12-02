# QA report — issue #321: operator sidebar EN/TR/AR/RU + Hotelbeds test visibility

Status: **findings, no code changes** (non-code lane).
Date: 2026-11-22 21:40 UTC. Audited revision: base `claude/clever-thompson-awnwcc` @ `c194ef8`.

## How this was measured

No staging accounts were available, and the deployed site serves a static corporate page
(`/app/`, `/api/health`, `/ready` all 404). So the repo's own Playwright harness was run
against a local build of the base branch:

```bash
npm ci
npm run build:server
# Postgres on localhost:55432, DB bed4book_qa_serhat, 54 migrations applied
ADMIN_EMAIL=... ADMIN_PASSWORD=... node dist-server/server/bootstrap-admin.js
PORT=3919 ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx server/index.ts
BASE_URL=http://127.0.0.1:3919 ADMIN_EMAIL=... ADMIN_PASSWORD=... node tools/ui-shots.e2e.mjs
```

The harness produced 136 screenshots: 17 pages × EN/TR/AR/RU × desktop 1440 / mobile 390.
Role parity was checked with seeded `system_admin`, `master_agency` (DMC, full package),
`sub_agency`, and `back_office` users.

## Results

| # | Check | Result |
|---|-------|--------|
| 1 | Operator sidebar order (12 groups) | PASS — Dashboard, Management, Reservations, Product & Contracts, Distribution & Pricing, Finance, Commercial, Operations, Flight, Integrations, Reports, HR |
| 2 | TR/AR/RU translations | FAIL — only the first label localizes; 11 of 12 remain English |
| 3 | Turkish leaks in EN/AR/RU | FAIL — 8 strings (see below) |
| 4 | AR RTL at document level | PASS — `dir=rtl` on `html`, `body`, `#sidebar` |
| 5 | AR mobile drawer side | FAIL (polish) — opens from the LEFT under `dir=rtl` |
| 6 | Sidebar overflow / overlap | PASS — `scrollWidth == clientWidth`, zero overlapping items |
| 7 | Accessibility labels | FAIL — hardcoded Turkish `aria-label`s in `web/index.html` |
| 8 | DMC / sub-agency must NOT see Hotelbeds (S4.14: operator-only) | PASS — `canSearchHotelbeds` is `system_admin` only (`web/app.js:1962`); DMC sees no toggle and no Integrations entry. Correct for DMC. |
| 9 | Hotelbeds entry for the back_office operator | FAIL — same `system_admin` gate hides the test toggle, and `navAdmin()` gives `back_office` no Integrations item. The operator role cannot reach S4.14 at all. |
| 10 | DMC vs operator menu parity | INFO — DMC 8 groups vs operator 12; 6 overlap. Differences follow the S1.2 tables (DMC: My Products, My Sub-agencies; operator: Distribution & Pricing, Commercial, Flight, Integrations, HR). |
| 11 | Operator Integrations surface (system_admin) | PASS — "Add Hotelbeds", "Open Hotelbeds test bookings", "Make test booking", "TEST ENVIRONMENT" all render |
| 12 | Hotelbeds result texts in 4 languages | PASS (static) — `hotelbeds.*` has 47 keys in all four dictionaries; `equalKeys() === true`; 0 missing, 0 identical-to-EN in TR/AR/RU |
| 13 | Live connection test + test booking + cancel | **BLOCKED** — needs Hotelbeds TEST credentials; none available in this environment |
| 14 | Dead links | PASS — no dead links observed |
| 15 | TEST badge visible where exposed | PASS for `system_admin` — "Show Hotelbeds test results" + "TEST ENVIRONMENT" |

Turkish leaks: `Görünüm`, `Sistem yöneticisi`, `Çıkış`, `Şirket bilgileri`,
`Platform markası · Yakında`, `Pazar yeri dağıtımı`, `Transfer · Yakında`, `Tur · Yakında`.

Root cause for rows 2-3: `web/i18n.js` defines `nav.*` keys but no `department.*` keys, so
`navLabel()` falls back to the hardcoded labels in `web/app.js` (`departments()`,
`adminNav()`). Row 5 is a CSS logical-property gap. Rows 8-9 are a hardcoded role check.

## Screenshots

| File | Shows |
|------|-------|
| `screens/en-desktop-sidebar.png` | EN sidebar, 12 groups |
| `screens/tr-desktop-sidebar.png` | TR: only "Panel" localized |
| `screens/ar-desktop-sidebar.png` | AR: RTL, only first label localized |
| `screens/ru-desktop-sidebar.png` | RU: only first label localized |
| `screens/*-mobile-drawer.png` | Mobile drawer per locale; AR opens left |
| `screens/en-desktop-search-hotelbeds.png` | system_admin sees the Hotelbeds test toggle |
| `screens/en-desktop-integrations.png` | operator Integrations page: Add Hotelbeds, Make test booking, TEST ENVIRONMENT |
| `screens/dmc-search.png`, `dmc-search2.png` | DMC search page: no test toggle |
| `screens/backoffice-search.png` | back_office: no test toggle |
| `screens/sub-search.png` | sub_agency search page |
| `screens/*-integrations.png` | Integrations route per role (silently redirects to Dashboard) |

`report.json` holds the raw DOM audit (labels, overflow, overlap, leak list).

## Suggested fixes (for the web owner)

1. Add `department.*` keys for all 12 group ids in `web/i18n.js`; `equalKeys()` enforces parity.
2. Replace hardcoded `adminNav()` labels with `nav.<route>` keys; add the missing
   `nav.platform-settings`, `nav.query-log`, `nav.distribution`, `nav.dmc-subagencies`,
   `nav.dmc-approvals`, `nav.ai-center`.
3. Widen `canSearchHotelbeds` to include `back_office` (keep `master_agency` excluded — S4.14 is
   operator-only); keep the TEST badge mandatory.
4. Add Integrations to `back_office` navigation.
5. Localize static `aria-label`s in `web/index.html`; add a regression test that no
   `[çğıöşüÇĞİÖŞÜ]` appears in EN/AR/RU DOM text.
6. Anchor the mobile drawer to the right in RTL (`inset-inline-start: auto;
   inset-inline-end: 0`).
