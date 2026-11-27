# PREVIEW-QA-3 — site preview, SITE-R2 home, no login

Task #1348. Milestone M3. Spec: S1.25 at
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:341`, test IDs S1-240..242 on the next line, the
"S1.25'e ek" layout rules at `:479-486`. Host:
`https://bed4book-site-preview-staging.up.railway.app`. Measured 2026-11-27 21:50-21:55Z, base
`1d24a985`. No login used; app rows are out of scope this round (PREVIEW-QA-2 covered them).

**The preview now serves the SITE-R2 home.** `corporate-site/index.html` is 88 lines,
sha256 `ec77d21fd9c463ad`, byte-identical to `site/preview-base` @ `cdc611f0` (also
`site/preview` @ `efcfad69`). `/en/` = `d9db56cec32fc02f` of the same branch,
`/ai-first-solutions.html` = `66973f02cfc72902` (36 lines). Deploy time `last-modified:
Fri, 27 Nov 2026 21:19:34 GMT`. So PREVIEW-QA-2's finding 1 (stale build) is closed.

**Verdict: 10 PASS / 6 FAIL / 1 N/A** over the PREVIEW-QA-2 site rows. Three findings from that report are now fixed (section 3).

## 1. PREVIEW-QA-2 rows, re-run

| Row | Check | Result |
| --- | --- | --- |
| L1 | site `/` loads | PASS, 200, 88 lines, sha = `cdc611f0` (was a 03:50Z build) |
| L2 | `/ai-first-solutions.html` loads | PASS, 200, 36 lines, sha = `cdc611f0` |
| L4 | unknown path | **FAIL**, `/no-such-page-xyz` -> 200 + landing page (unchanged) |
| G1 | default language TR | PASS, `lang="tr"`, title "B2B Seyahat Operasyonu Icin Tek Panel" |
| G2 | TR -> EN | PASS, `./en/` link, `lang="en"`, h1 "RUN YOUR B2B TRAVEL OPERATION FROM ONE PANEL", TR link back, 0 Turkish characters |
| G3 | chrome has AR | **FAIL**, 0 `data-ar`; `/ar/` returns the TR page (200, same 13484 B) |
| G4 | chrome has RU | **FAIL**, 0 `data-ru`; `/ru/` and `/de/` also return the TR page |
| G5 | apply panel in 4 languages | **FAIL**, no apply panel in this build (0 `apply-*` testids, 0 "Basvuru"); the CTA is a mailto plus the app login form |
| G6 | apply panel AR direction | N/A, no panel |
| K1/K2 | raw keys, `undefined`, `NaN` | PASS, 0 on home, `/en/`, ai-first |
| N1 | home anchors | PASS, 15 in-page anchors, 0 dead (6 section ids) |
| N2 | ai-first product anchors | **FAIL**, `#hotel-wholesale` exists as a link, click sets the hash but `scrollY` stays 0 and no element carries the id; all 15 product ids are still absent |
| N5 | `/robots.txt`, `/sitemap.xml` | **PASS, fixed**: `text/plain` 70 B, `text/xml` 859 B with `xhtml:link` alternates |
| C1-C3 | console / page errors | PASS, 0 on all three pages |
| M1-M3 | 375x812 overflow | PASS, 0 px on home, `/en/`, ai-first |
| S1-241 | single `h1` | PASS, 1 `h1` (was 6, all from hidden `detail-*` panels) |
| AR locale | Arabic browser on home | **FAIL**, `lang` stays `tr`, no `dir`, 0 Arabic characters |

## 2. The S1.25 layout rules (`:479-487`)

| Rule | Deployed | Status |
| --- | --- | --- |
| 5.1 apply form in the hero, globe centred | no apply form at all | not in build |
| 5.2 drop "Donusu durdur" + NASA credit | 0 occurrences of either | PASS, fixed |
| 5.3 drop "Global baglanti agi" + "Ornek is akisi", roadmap stays, Hakkimizda last | both sections gone, but no roadmap section exists and `#why` (Hakkimizda) is section 1 of 6 | **FAIL** |
| 5.5 one language selector, top bar only | one EN switch, header and footer | PASS |

## 3. Fixed since PREVIEW-QA-2

1. The stale build: the host serves the SITE-R2 page (`cdc611f0`).
2. `robots.txt` and `sitemap.xml` are real files, not the landing page.
3. One `h1`; the "Donusu durdur" button and the NASA credit are removed, not hidden.
4. The double logo download is gone: `header-unified.svg` is no longer referenced, so the mark
   costs 383 KB once instead of 779 KB. Home weight is now about 0.45 MB (13 KB HTML, 14 KB CSS,
   13 KB JS, 383 KB logo, 25 KB webp) against 6.25 MB in PREVIEW-QA-2.

## 4. Introduced or still open — fix items for Claude-PC (no code here)

1. **Soft 404 everywhere.** `/no-such-page-xyz`, `/ar/`, `/ru/`, `/de/`, `/en/en/`,
   `/en/ai-first-solutions.html` all answer 200. The last one is the worst: an EN nav path that
   silently renders the TR home. Return 404, and do not fall back to TR for a language path until
   that language exists.
2. **Two languages of four.** S1-242 wants TR/EN/AR/RU with RTL. Only TR and EN exist, and an
   Arabic browser gets the Turkish page with no `dir`.
3. **Apply panel gone.** S1.25'e ek 5.1 puts the apply form in the hero; today the hero has a
   search-style form that posts to the app plus a `mailto:` CTA. Either build the panel or record
   the decision that the mailto replaces it.
4. **15 dead product anchors on ai-first.** The nav and cards link to `#hotel-wholesale` …
   `#strategic-partnerships`; the renderer emits none of those ids, so every link scrolls nowhere.
5. **Layout 5.3 is half done.** Hakkimizda is section 1 and must be last; the roadmap block the
   rule keeps is gone. Also `hreflang` and the sitemap cover only tr/en: add ar/ru when built, else
   drop them from the alternates.
6. Optimisation, not a defect: the 383 KB PNG logo and `cache-control: no-store` on every response.
