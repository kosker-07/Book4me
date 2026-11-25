# BED4BOOK AI-First — Task 20 QA evidence (interim)
Branch: `website/ai-first-commercial-preview`
Scope: `corporate-site/ai-first-solutions.html`, `corporate-site/index.html`, 15 product markdown/SVG pairs.
Status: **PARTIAL — source-level checks performed; browser/device/regression and factual approval remain open.**

## Source-level checks completed
- [x] 15 unique product IDs and 15 EN/TR content pairs parsed from embedded product data.
- [x] Category distribution: 2 Hotel Distribution & Contracting, 3 B2B Commerce & Distribution, 5 Travel Products & Packaging, 2 AI & Travel Technology, 3 Corporate & Partnerships.
- [x] Every product contains EN and TR editorial sections and a distinct SVG filename.
- [x] All 15 referenced SVG files exist on the feature branch and contain SVG title and description elements.
- [x] Product detail routes, homepage navigation link, B2B Login and Contact Us targets present in source.
- [x] Commercial AI claims use concept/verification language in product content.
- [x] Active-product-only rendering implemented; 15 detail SVGs are not all inserted into the DOM simultaneously.
- [x] Logo visibility defect fixed: removed `opacity:0` from original logo image.
- [x] Markdown renderer now supports second-level headings in addition to third-level headings.
- [x] Guarded localStorage reads/writes and invalid URL hash decoding to prevent hard failures in restricted browsers.
- [x] Narrow-screen header and image sizing rules included.

## Not yet verified — blocking final task 20 acceptance
- [ ] Execute browser tests for 15 detail routes in both languages, including keyboard and screen-reader navigation.
- [ ] Verify real responsive rendering at mobile/tablet/desktop breakpoints and ensure no horizontal overflow.
- [ ] Check SVG display, original logo, header wave, link targets and contact section visually in actual browser.
- [ ] Run performance measurements, including LCP/CLS and network transfer size on representative mobile devices.
- [ ] Validate HTML, JS runtime errors, broken internal links, and regression against existing corporate homepage.
- [ ] Verify actual platform capabilities and every public-facing statement with product owner/approved specs; technology licensing remains future-only.
- [ ] Obtain owner approval before production release.

## Deployment and scope
No merge or deployment. Task 20 remains **OPEN** until browser/device tests and owner-level factual review are complete. Task 21 visual review PDF and task 22 PR are not started.

## Follow-up QA implementation
- [x] Removed editorial-only "Hero / Ana başlık" headings from the rendered page while retaining the actual headline and body text.
- [x] Added executable Node source-level regression checks at `corporate-site/tests/ai-first-source.test.cjs`. The checks assert 15 unique EN/TR products, five-category distribution, each SVG file with title/description, navigation targets, original brand references, route guards and future-only claims.
- [ ] **Execution evidence is still required**: the test file was committed but has not been executed in GitHub Actions or a verified local checkout during this turn. Do not treat its presence as a passing test.
- [ ] Full Playwright/browser and visual QA remains blocking. No completed CI/browser run is claimed.


## 2026-11-21 — GitHub-source validation executed
- **43 PASS / 0 FAIL** in a read-only JavaScript assertion run against freshly fetched GitHub branch content: product count/IDs, five-category distribution, all 15 EN/TR content pairs, all 15 SVGs with title/description, original logo and wave references, navigation, hash routing, active-product-only rendering and preview wording.
- This run used the available JavaScript orchestration environment to execute equivalent assertions on GitHub-fetched sources. It was **not** the Node CLI test file running in CI; no CI status or browser result is implied.
- Local Git clone attempt was blocked by unavailable GitHub DNS/network in the execution container.
- Remaining: execute committed Node test in CI or checkout, actual browser/mobile visual/accessibility/performance/regression checks and factual approval. Task 20 stays OPEN.

## Browser CI automation added
- [x] `corporate-site/tests/ai-first-browser.spec.cjs`: 15 detail routes × EN/TR = 30 browser cases, SVG load, language switching, original logo, B2B login, JS errors, horizontal overflow; category navigation and homepage regression smoke checks.
- [x] `corporate-site/playwright.config.cjs`: Chromium desktop and mobile device projects, failure traces/screenshots.
- [x] `.github/workflows/corporate-ai-first-qa.yml`: isolated preview-branch push trigger, Node source test and Playwright browser jobs.
- [ ] **GitHub Actions result unverified**. The latest commit status endpoint returned no statuses and the available workflow-run lookup returned no PR-triggered runs; that lookup does not cover all push-triggered runs. Do not infer that the jobs passed or failed.
- [ ] Browser evidence and performance/accessibility sign-off still pending. Keep task 20 OPEN, no merge/deploy.

## Additional test coverage
- [x] Added Playwright assertions for semantic main/navigation landmarks, skip-to-content target, image alternative text, HTTP 4xx/5xx local asset failures, and successful SVG decoding.
- [x] Added responsive overflow checks at widths 320, 375, 430, 580, 768, 900, 1024 and 1440 px, in addition to desktop/mobile browser projects.
- [ ] These new browser assertions are committed but **not verified as passing**. CI workflow status remains unavailable from the current connector; owner approval, browser execution evidence, performance and screen-reader review remain pending.

## Owner-authorized full QA trigger — 2026-11-21
Owner explicitly requested all tests to start. This commit triggers the preview-branch push workflow (source + desktop/mobile Chromium Playwright). Results must be verified from Actions; a successful GitHub commit does not prove job execution. No merge or production deployment authorized.

## Additional source-test execution evidence
- Executed the **exact committed source-test script body** in a JavaScript runtime with Node `fs`, `path`, and `assert` interfaces emulated against freshly fetched GitHub files. All 15 SVG files and both HTML files were supplied. **180 assertions PASS / 0 FAIL**. The script's success message was emitted.
- This is stronger than a manual spot check but **is not an actual Node CLI, GitHub Actions, or Playwright browser run**. It does not validate browser rendering, network behavior or GitHub CI conclusions.
- GitHub Actions status/PR-run connector lookups remain empty; push-triggered runs are not covered by the available workflow-run lookup. Task 20 remains OPEN.


## 2026-11-21 — Commercial claims versus binding specifications
- [x] Audited all 15 EN/TR product positioning statements against project/technical specs, S1, S2, S4, RateRelay, search-engine spec and master work plan. See `AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md`.
- [x] Recorded each product as IN SCOPE, PLANNED, CONDITIONAL or FUTURE; explicit no-live-guarantee publication restrictions.
- [ ] Still required for any stronger 'live now' marketing claim: production/runtime acceptance proof, contracted supplier coverage, and owner approval. Spec consistency does not certify feature deployment.

## 2026-11-22 — Exact-HEAD CI acceptance reconciliation

- Verified PR #374 HEAD before this documentation update: `d5aed8ad9312b98be2bf4b9b6c5b811109bc07d0`.
- GitHub Actions run [#41](https://github.com/kosker-07/Book4me/actions/runs/44954254803) completed SUCCESS: source SUCCESS; browser SUCCESS; desktop Chromium 59/59 and mobile Chromium 59/59, **118/118 browser tests passing**. No test scope reduction.
- Artifact evidence: [34 screenshots](https://github.com/kosker-07/Book4me/actions/runs/44954254803/artifacts/14730043635), [6 lab performance JSONs](https://github.com/kosker-07/Book4me/actions/runs/44954254803/artifacts/14730621699), [6 axe accessibility JSONs](https://github.com/kosker-07/Book4me/actions/runs/44954254803/artifacts/14729739704).
- Automated keyboard-route, image decoding, broken-asset, responsive-overflow and axe WCAG 2.1 A/AA checks passed. These are **not** evidence of an actual NVDA/VoiceOver manual session; do not label them as such.
- Commercial audit: `AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md` maps 15 EN/TR products to specifications; **PASS WITH RESTRICTIONS** for preview/conditional wording, not a live-feature certificate.
- **Unclosed release gates:** human inspection of screenshot pixels for clipping/overlap/brand quality; actual keyboard + NVDA/VoiceOver reading order, names, state announcements and focus behavior; runtime proof of any advertised live integration, partner coverage or transactional workflow. Track those as unverified rather than silently accepting them.
- Owner authorized continued QA and release preparation. No merge, production deployment or environment modification was performed. This documentation-only change requires its **own new HEAD CI result** before claiming green.

## 2026-11-22 — Post-documentation HEAD CI verification

- Exact PR HEAD `a64e0d8caed8ed74de3f19ce4f8753b5c973f3ca` verified against [GitHub Actions run #43](https://github.com/kosker-07/Book4me/actions/runs/44966159918): `source=success`, `browser=success`; desktop 59/59 and mobile 59/59, total **118/118 PASS, 0 FAIL**. Browser job log inspected, no failure lines.
- Latest run has visual, performance and accessibility artifacts (34 expected screenshots, 6 lab performance records, 6 axe reports; artifact ZIPs present and unexpired). Artifact existence and automated assertions do not replace manual image inspection or actual assistive-technology use.
- Release status remains **PREVIEW QA AUTOMATED PASS / MANUAL AND LIVE CAPABILITY ACCEPTANCE OPEN**. Commercial claims audit remains **PASS WITH RESTRICTIONS**. No merge/deploy/environment changes.
- This report-only commit changes the exact HEAD; CI on the resulting SHA must again be checked before claiming that SHA green.
