# BED4BOOK Corporate Website — AI-First Implementation Work Plan
Status: Draft for owner review. Branch: website/ai-first-commercial-preview. No live deployment authorized.

## Non-negotiable principles
- Positioning: "You Lead. AI Operates." / "Siz Yönetin. Yapay Zekâ Operasyonu Yürütsün."
- AI is a cross-product operating layer, not merely the 11th product.
- Separate current product capabilities from planned AI automations. Never claim unimplemented AI is live.
- Commercial website EN/TR, dark-only, original BED4BOOK logo, red/black/white and premium Liquid Glass design.
- No changes to application business rules, specifications, payment logic, or existing Static Packaging implementation.
- Stage all changes in an isolated branch; test and review before any merge. Owner approval required for live deployment.

## Execution queue — sequential, one item at a time
- [x] 01. Inventory existing corporate site pages, routes, content and assets; record baseline. See AI_FIRST_BASELINE_AUDIT.md.
- [x] 02. Build EN/TR site-wide messaging system: hero, value proposition, human control versus AI operations, CTAs and capability-status language. See AI_FIRST_MESSAGING_EN_TR.md.
- [x] 03. Hotel Wholesale: EN/TR commercial draft and product-specific SVG concept created (products/01-hotel-wholesale.md and products/hotel-wholesale-ai-flow.svg); live feature verification and website integration remain in tasks 18–20.
- [x] 04. Hotel Contracting: bilingual editorial draft and original AI workflow SVG added (products/02-hotel-contracting.md, products/hotel-contracting-ai-flow.svg); product verification and website integration remain pending under tasks 18–20.
- [x] 05. DMC Management: EN/TR editorial draft and custom AI workflow SVG created (products/03-dmc-management.md and products/dmc-management-ai-flow.svg); live feature verification and site integration remain tasks 18–20.
- [x] 06. B2B Marketplace: bilingual copy and original workflow SVG drafted (products/04-b2b-marketplace.md, products/b2b-marketplace-ai-flow.svg); capability verification and website integration remain tasks 18–20.
- [x] 07. Global Distribution: EN/TR editorial draft and original conceptual SVG added (products/05-global-distribution.md, products/global-distribution-ai-flow.svg); geographic and feature verification and website integration remain pending under tasks 18–20.
- [x] 08. Flight & Charter: bilingual editorial draft and original workflow SVG added (products/06-flight-charter.md, products/flight-charter-ai-flow.svg); current flight capabilities and site integration still require verification in tasks 18–20.
- [x] 09. Transfer Services: bilingual editorial draft and original workflow SVG added (products/07-transfer-services.md, products/transfer-services-ai-flow.svg); live capability verification and site integration remain pending under tasks 18–20.
- [x] 10. Tours & Activities: EN/TR editorial draft and original workflow SVG created (products/08-tours-activities.md, products/tours-activities-ai-flow.svg); verify capabilities and integrate into website during tasks 18–20.
- [x] 11. Static Packaging: bilingual editorial draft and dedicated SVG concept created (products/09-static-packaging.md, products/static-packaging-ai-flow.svg); existing operator/DMC-owned inventory and proposed AI features explicitly separated. Feature verification and website integration remain tasks 18–20.
- [x] 12. Dynamic Packaging: EN/TR editorial draft and conceptual workflow SVG created (products/10-dynamic-packaging.md, products/dynamic-packaging-ai-flow.svg); AI and live supplier capabilities explicitly unverified. Feature verification and site integration remain tasks 18–20.
- [x] 13. AI & Automation: bilingual cross-platform operating-layer editorial draft and custom SVG created (products/11-ai-automation.md, products/ai-automation-operating-layer.svg); human approvals, permissions and per-workflow capability status defined. Verify actual AI features and integrate website under tasks 18–20.
- [x] 14. Technology Solutions: bilingual editorial draft and original SVG concept added (products/12-technology-solutions.md, products/technology-solutions-ai-flow.svg); commercial benefits without sensitive architecture details. Capability verification and website integration remain tasks 18–20.
- [x] 15. BED4BOOK Vision: EN/TR editorial draft and original five-pillar SVG concept added (products/13-bed4book-vision.md, products/bed4book-vision-pillars.svg); owner brand review and website integration remain tasks 18–20.
- [x] 16. Technology Licensing: bilingual future-only editorial draft and SVG concept created (products/14-technology-licensing.md, products/technology-licensing-future-flow.svg); no launched licensing offer or rights implied. Owner/legal review and site integration remain pending.
- [x] 17. Strategic Partnerships: bilingual audience-specific editorial draft and original workflow SVG created (products/15-strategic-partnerships.md, products/strategic-partnerships-ai-flow.svg); partner contact CTAs and commercial approval safeguards included. Public claims, contact functionality and website integration remain tasks 18–20.
- [x] 18. Implemented an isolated AI-first solutions hub (corporate-site/ai-first-solutions.html) with five categories, 15 hash-routed bilingual product detail views, EN/TR switch, preserved B2B Login and Contact Us links; linked hub from the existing homepage menu. Source-based integration only: browser/accessibility/regression validation remains task 20; visual polish and performance task 19. No deploy.
- [x] 19. Integrated all 15 differentiated SVG concepts into their respective AI-first detail routes; verified each asset exists and contains SVG title/description. Improved narrow-screen header/layout and responsive 16:9 image presentation; optimized rendering to mount only the active detail view and load only its SVG. Source-level implementation complete; browser/device performance measurements and visual QA remain task 20. No deploy.
- [ ] 20. QA: bilingual completeness, broken links, responsive layout, accessibility, factual/AI-status review and existing site regression.
- [x] 21. Generated owner visual-review PDF from verified GitHub Actions #23 screenshots (homepage, overview, 15 detail pages; desktop/mobile first-screen comparisons). Full-page originals retained in artifact 14714377753. Owner approved visual direction in chat; no merge/deploy.
- [x] 22. Review PR #374 is open as DRAFT with screenshot artifact 14714377753 and passing source/browser CI run 44923268834; no merge/deploy. Factual claim sign-off and performance metrics remain open under task 20.

## Detail-page acceptance criteria
Each page: hero headline; what it does; audience; commercial benefits; a realistic use case; 'You Lead' human decisions; 'AI Operates' assisted/automated workflows with accurate status labels; related solutions; contact CTA; EN/TR parity; relevant visual.

## First action
Inspect the current corporate-site implementation and map existing components and links before editing.