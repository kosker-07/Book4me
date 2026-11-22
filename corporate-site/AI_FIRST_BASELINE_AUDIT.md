# Corporate Site Baseline Audit — 2026-11-21

Source: corporate-site/index.html on isolated preview branch. Read-only audit; no website runtime changes.

## Confirmed implementation
- Existing corporate homepage is a large single HTML file (~128,629 characters) with inline CSS and six script blocks.
- Existing section IDs: marketplace, about, global-network, v2-solutions, detail-marketplace, detail-distribution, detail-contracts, detail-technology, detail-ai, detail-global, workflows, roadmap, contact.
- Existing solution detail sections: **six**, not the required fifteen.
- Current content uses in-page fragment navigation and links to agent.bed4book.com/app/ for B2B access.
- Current header uses header-unified.svg and an inline ribbon animation fallback. Visual movement is NOT verified by this static audit.
- Existing UI has dark styling and EN/TR-related functionality; both need runtime QA before acceptance.
- Existing external globe/map imagery references NASA; do not replace original brand artwork or add forbidden globe branding.

## Gaps versus approved AI-first brief
1. Fifteen distinct product detail pages/sections with full EN/TR content (currently six detail IDs).
2. Consistent "You Lead. AI Operates." hero and human/AI responsibility split.
3. Each product's actual capability versus planned AI-automation status clearly labelled.
4. Product-specific visuals and mobile/desktop screenshot QA.
5. Accessibility, navigation and regression tests.
6. Owner-approved review PDF and PR.

## Implementation safeguards
- Preserve existing header artwork and original logo.
- Preserve B2B Login URL and contact paths.
- Do not alter app, payments, tenancy, or Static Packaging behavior.
- Make changes only on website/ai-first-commercial-preview.
- Do not merge or deploy without owner approval.

## Next
Write bilingual global messaging and product-level copy, then implement progressively on this branch.