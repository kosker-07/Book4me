# PREVIEW_QA_4_HERO - site hero recheck on the #1415 build

Task #1447 (PREVIEW-QA-4, #1411 SITE-HERO-1). Non-code QA, no login.
Run: **2026-11-28 15:05-15:16 UTC**. Base `claude/clever-thompson-awnwcc` @ `165858b8`.
Docs-only deliverable. No product code, no `web/` file, no spec change, no database, no env change.

Preview under test: `https://bed4book-site-preview-staging.up.railway.app/`

| Item | Value |
| --- | --- |
| `etag` | `W/"6b0aedd7-235b2"` |
| `last-modified` | `Sat, 28 Nov 2026 15:05:59 GMT` |
| `content-length` | 144,818 B |
| Previous build (PREVIEW-QA-3) | `W/"6b0a064e-3c3d"`, 15,421 B, `Fri, 27 Nov 2026 22:38:06 GMT` |
| Build identity | served bytes are **identical** to `corporate-site/index.html` at PR **#1415** head `2a4ec582` (144,818 B, same sha1) |

So the deploy refreshed at 15:05:59Z and step 1 passes: the preview now serves the #1415 build, not the
SITE-R2 home.

## 1. Summary

| # | Check (task #1447 step) | Result |
| --- | --- | --- |
| D1 | No horizontal scroll at 1440 / 1366 / 390 | **PASS** (0 px at all three) |
| D2 | "Siz onaylayın..." gone, incl. the `#workflows` heading | **PASS** (0 hits; heading is now "Rutin işler için örnek akış") |
| D3a | Pre-login language switch works | **PASS** (in-place TR -> EN, `lang=en`, same URL) |
| D3b | `?lang=` honoured | **FAIL** (`?lang=en` still serves `lang="tr"`) |
| O1 | Hero is one screen at 1440x900 | **PASS** (hero 109..900, form bottom 746) |
| O2 | Globe centred | **PASS with a number**: canvas centre x = 661 vs viewport centre 720 (-59 px; -56 px at 1366) |
| O3 | "Partnerimiz Olun" form on the right | **PASS** (form 931..1378, inside the first screen) |
| O4 | "Hakkımızda" is the last section | **PASS** (`#about` 3984..4522, footer after) |
| O5 | "Global bağlantılarımız" removed | **PASS** (0 hits) |
| O6 | Menu untouched | **PASS** (6-item bar matches base: Ana Sayfa, Hakkımızda, Çözümler, Yol Haritası, İletişim, B2B Giriş) |
| O7 | "Dönüşü durdur" button and "NASA Blue Marble" credit removed (spec S1.25 §5.2) | **FAIL** (both still on the page, 3 occurrences each) |
| O8 | "Örnek iş akışı" section removed (spec S1.25 §5.3) | **FAIL** (`#workflows`, 2064..2776, heading "Rutin işler için örnek akış") |
| O9 | Single `h1` per page (spec S1.25, test S1-241) | **FAIL** (6 `h1` in DOM, all inside hidden detail panels, 0 visible `h1`) |
| O10 | canonical / hreflang / OG / Twitter (test S1-241) | **FAIL** (0 of each; unchanged from PREVIEW-QA-1) |

Three defects block sign-off (O7, O8, O9). D3b and O10 are carry-overs, listed with their own rows
because the same deploy was measured.

## 2. Build identity

| Evidence | Value |
| --- | --- |
| `curl -sI .../` | 200, `etag "6b0aedd7-235b2"`, 144,818 B |
| served body | 144,818 B, `grep -c "Merkezi Pazaryeri"` = 3 |
| `origin/site/claude-pc-site-hero-1:corporate-site/index.html` (head `2a4ec582`) | 144,818 B, same marker count |
| byte compare | identical (`wc -c` both 144,818; sha1 equal) |
| old SITE-R2 markers | `Panele giriş yap` absent, `B2B Giriş` present, `#marketplace` present |

The lag line posted at 14:32Z was correct at the time; the Railway deploy landed at 15:05:59Z.

## 3. D1 - horizontal scroll

| Viewport | `scrollWidth - clientWidth` | `documentElement.scrollHeight` |
| --- | --- | --- |
| 1440x900 | 0 | 4600 |
| 1366x768 | 0 | 4491 |
| 390x844 | 0 | 8205 |

PREVIEW-QA-3 defect 1 (a 2025 px `svg.b4b-inline-ribbon` in the header) is fixed.

## 4. D2 - the removed sentence

| Probe | Count on this build |
| --- | --- |
| `Siz onaylay` (body text, case-insensitive) | **0** |
| `#workflows` heading text | "Rutin işler için örnek akış" |
| `Global bağlant` | **0** |

PREVIEW-QA-3 defect 2 is fixed: the old sentence is gone from the heading. The section itself still
exists, which is O8 below.

## 5. D3 - language

**Switch works in place (PASS).** At 1440x900, clicking the header `EN` control changes the headline
h1/h2 text "Merkezi Pazaryeri" -> "Central Marketplace", `documentElement.lang` becomes `en`, and the
URL stays `/` (no navigation). The same click works at 390x844, where the header pill is visible at
top 162 and the panel row of four buttons (TR/EN/AR/RU) sits at top 973.

**`?lang=` is not honoured (FAIL).** All four values return the Turkish page:

| Request | Served |
| --- | --- |
| `/?lang=en` | `<html lang="tr" data-theme="dark">` |
| `/?lang=tr` | `lang="tr"` |
| `/?lang=ar` | `lang="tr"` |
| `/?lang=ru` | `lang="tr"` |

**Also: `/en/`, `/ar/`, `/ru/` are soft 404s.** Each answers 200 with the identical 144,818 B body and
`lang="tr"`. So a shared or translated link never opens that language. This is the same class as
PREVIEW-QA-1 row S1-242; on this build it is worse than "no path", because the header does not link to
`/en/` either, so the in-place switch is the only route to EN.

## 6. Owner list from #1411

Measured at 1440x900 with `data-theme="dark"`, TR locale, no login.

| Row | Measurement | Result |
| --- | --- | --- |
| One screen | `#marketplace` 109..900 (h 791); the form band 279..765, form 361..746 | PASS |
| Globe centred | `#marketplace canvas` 344x344 at left 489, centre x 661; viewport centre 720 (1366: 627 vs 683) | PASS, 59 px left of centre |
| Form right | `form` 447x385 at left 931, right edge 1378 | PASS |
| "Hakkımızda" last | `#about` 3984..4522, footer 4523 | PASS |
| No "Global bağlantılarımız" | 0 hits | PASS |
| Menu untouched | header: Ana Sayfa, Hakkımızda, Çözümler (6 detail links), Yol Haritası, İletişim, B2B Giriş | PASS |
| No "Dönüşü durdur" / NASA credit | `button[data-globe-toggle]` text "Dönüşü durdur" x3, `science.nasa.gov` credit link x3 | **FAIL** |

The 59 px offset is the 3-column grid: headline 43..409, globe 489..833, form 931..1378. The globe is
centred between the two side columns, not on the page axis. If the owner wants the page axis, the canvas
needs +59 px; that is a lead decision, not a QA call.

## 7. Spec S1.25 section 5 rows

Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:479` (section 5, "Kurumsal site
(S1.25'e ek)"), test IDs at `:491` (S1-331 "form hero'nun üstünde, küre ortada, kaldırılan bölümler yok,
Hakkımızda en altta").

| Rule | Text (abridged) | Result |
| --- | --- | --- |
| 5.1 | Form in the hero, globe in the middle, small headline, form beside the globe | PASS (form band 279..765 inside 109..900) |
| 5.2 | "Dönüşü durdur" button and "NASA Blue Marble" credit removed | **FAIL** |
| 5.3 | "Global bağlantı ağı" and "Örnek iş akışı" sections removed; roadmap stays; Hakkımızda last | Global: PASS; workflows: **FAIL**; roadmap: PASS (`#roadmap` 2776..3618); Hakkımızda: PASS |
| 5.4 | "Ekosistem" text rewritten with allowed claims only | not measured this round (claims audit is #S1-242 scope) |
| 5.5 | Language selector only in the top bar, single | observation: at 390 the header pill (TR/EN) and the panel row (TR/EN/AR/RU) both render; needs a lead read whether the panel row counts as a second selector |

## 8. Defects to fix (all in `corporate-site/index.html` of PR #1415)

1. **P1 - globe controls.** `button[data-globe-toggle]` ("Dönüşü durdur" / "Pause rotation") and the
   `science.nasa.gov` Blue Marble credit link are still rendered (3 each). Spec §5.2 removes both. The
   controls are `disabled` until the texture loads, so the visible defect is the credit link plus the
   hidden-then-enabled button.
2. **P1 - "Örnek iş akışı" section.** `#workflows` (2064..2776, heading "Rutin işler için örnek akış",
   sub-heading "Örnek iş akışı") is still a page section. Spec §5.3 removes the section, not only its
   old headline.
3. **P2 - heading structure.** The page ships 6 `h1` (one per hidden `#detail-*` panel, each 0x0) and no
   visible `h1`; the hero headline and every section heading are `h2`/`h3`. Spec S1.25 requires a single
   `h1`; test S1-241 covers it. PREVIEW-QA-3 measured 1 `h1` on the SITE-R2 build, so this regressed
   when the detail panels came back.
4. **P2 - `?lang=` and language paths.** `?lang=en|ar|ru` and `/en/`, `/ar/`, `/ru/` all serve the TR
   page (200, identical bytes). The in-page switch works, so this is link/share behaviour, not the
   switch itself.
5. **P3 - technical SEO carry-over.** 0 canonical, 0 `hreflang`, 0 `og:`/`twitter:` meta on this build
   (test S1-241). Unchanged from PREVIEW-QA-1; listed so the SEO row is not read as fixed by #1415.

## 9. What was not measured

- No login, no account, no password: every app screen is out of scope this round (#1447 scope note).
- Lighthouse is not run (no perf or SEO score is claimed here).
- `//ar/` and `//ru/` body text is not evaluated: those paths never leave TR, so a translation review
  there would measure the TR copy.
- 5.4 claims audit is not repeated; it is #S1-242 scope and PREVIEW-QA-1 already recorded it.

## 10. Evidence

| Artefact | Where |
| --- | --- |
| Desktop 1440x900, first screen | `docs/qa/preview-qa-4-hero/screens/new-1440-top.png` |
| Mobile 390x844, first screen | `docs/qa/preview-qa-4-hero/screens/new-390-top.png` |
| After the EN switch (1440) | `docs/qa/preview-qa-4-hero/screens/desktop-1440-after-en.png` |
| Raw body used for the identity compare | 144,818 B, sha1 equal to `2a4ec582:corporate-site/index.html` |
