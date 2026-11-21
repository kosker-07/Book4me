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
