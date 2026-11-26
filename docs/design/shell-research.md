# Shell / department areas — research and design basis (#756 rebuild)

Owner order: research global back offices, then every S1.2 department becomes its own area with a landing page and all of its sub-modules (Commercial includes CRM). Done in this order: research → ui-ux-pro-max design system (`--persist`) → taste-skill pass → design-motion → code.

## 1. Research (26 Nov 2026) — what was actually confirmed

| Source | What it confirms | What it does NOT confirm |
|---|---|---|
| Trawex "Travel Back Office System" (vendor page, fetched) | A wholesaler back office is a list of areas: Catalogue definition, Tour management, Automated supplier ordering, Partner booking (B2B), Reservation management, Document creation, Finances and accounting, Reports; plus travel-agent management, transactional accounting, credit limit and deposits, rates/discounts/allocation, commissions and markup control, multi-branch, BI reports | Not presented as named menu modules; marketing copy |
| SAMO-tour (en.samo.ru/tour.html and /tour/addons.html, fetched on the owner's pointer) | A tour-operator system groups its work by job: product management and price lists (calculation, catalogue, Excel/XML export), quoting services, booking wizards and applications, payments management (partner and buyer payments, client rewards = discounts and commissions), printed documents (vouchers, contracts, tickets, insurance), import/export, 1C integration, a deferred task system for price changes, advanced reporting with a report wizard; add-ons: B2B online booking (stop sales, special offers, free flight seats), GDS-avia and GDS-hotel integrations | CRM is not part of SAMO-tour (it is the separate SAMO-touragent product); contracts are not a functional area (only a printable document); the Russian module pages did not list quotas/contracts/finance as screens |
| PHPTravels back-office pages (search result) | Reservations, agents and suppliers; payments, agent credit, refunds and supplier settlements visible to finance together | Menu labels |
| Booking.com extranet guides (third-party: SiteMinder, Hostfully, Hospitable, Smoobu) | Areas are grouped by job: Rates & Availability, Inbox/messages, user and access management, performance/analytics, programmes | Exact current top-level menu (guides disagree; Partner Hub pages are authoritative) |
| Expedia Partner Central guides (third-party) | One workspace for property content, reservations, rates, availability, promotions, payments, reviews, support; revenue tools | A dedicated finance menu |
| Hotelbeds / TBO / Juniper | They appear as distribution partners that plug into such platforms | Any wholesaler back-office module list |

Honest limit: the searches returned vendor marketing and third-party guides; none of them gave an authoritative menu tree. SAMO-tour agrees with the same grouping (documents with reservations, price lists and quotas with product, payments and commissions with finance, reports with a wizard). They support one design decision only: **group by job (department), give each group one entry page that lists its modules, keep supplier/agent/finance areas separate from reservations.** SAMO adds no module to the lists: "not in spec = not built" (owner concepts README). The module lists themselves come from the binding spec (docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md S1.2, S1.21), not from the web.

## 2. ui-ux-pro-max (run for real, `--persist`)

Commands and persisted files: `docs/design/design-system/bed4book/MASTER.md`, `pages/app-shell.md`, `pages/department-landing.md`, `pages/crm.md` (see the PR "Skills used" section for each command line and excerpts).

What the tool returned and what was kept or rejected:

| Tool output | Decision | Why |
|---|---|---|
| Style "Glassmorphism": blur 10–20 px, 1 px border rgba(255,255,255,.2), light reflection, z-depth; a11y requires contrast ≥4.5, keyboard, visible focus, reduced motion | **Kept** | Matches the owner's Liquid Glass direction; blur lowered from 26 to 20 px |
| Density dial 8 (dense / dashboard), 8-point grid | **Kept** | Back-office rows (36 px), 12 departments in one screen |
| Page rules: "Highlight active nav item", "Each card: CTA button", "Add padding-top equal to nav height", "Avoid: wide tables breaking layout", "Avoid: single row actions only" | **Kept** | Department landing cards each get one action; active department highlighted |
| Pattern "Hero + Testimonials + CTA" / "Product Demo + Features" | **Rejected** | Marketing landing patterns, wrong for a signed-in back office |
| Style "Vibrant & Block-based" (department-landing) | **Rejected** | Conflicts with the Liquid Glass spec |
| Palette navy/gold or slate/green; fonts Playfair Display SC / Fira Sans | **Rejected** | Project rules win: anthracite + logo red tokens, system fonts, no new dependency |

## 3. taste-skill pass on the draft (references read and applied by hand)

The skill's scripts (Node, Chrome) were not run (standing owner rule: taste-skill scripts are not installed or run); the process was followed with its references: `copy.md` (five rules), `copy-moves.md`, `layout-v4.md`.

Draft of one department landing (Product & Contracts), then the check:
- h1 = the department noun ("Product & Contracts") — rule 3: a noun that names a thing ✔
- First screen holds one hard fact: "2 of 6 modules connected" — rule 2 ✔ (a count from the spec list, nothing invented)
- Module cards: title = noun ("Hotels", "Contracts"); card action = verb + object: "Open hotels", "Upload contract" — rule 4 ✔; unbuilt modules show no button, only the muted state "Not connected yet" (no "Learn more", no "Explore")
- At most two different action labels per card, one wording each — rule 5 ✔
- No metaphors, no invented figures, no placeholder text on screen ✔
- Rhythm: one list of modules per screen, equal left/right edges (grid of cards on the 8-point grid), unbuilt modules sorted after built ones.

Before → after (draft): "Discover everything in Product" / "Explore modules" → "Product & Contracts" / "Open hotels" (rule 1, 3, 4).

## 4. design-motion-principles (Create mode): weighting and motion plan

Project context: SaaS dashboard / back office → **Primary Emil (restraint), Secondary Jakub (polish), Jhey only for empty states.** Frequency gate applied per interaction:

| Interaction | Frequency | Decision |
|---|---|---|
| Sidebar department expand/collapse, nav clicks | hundreds a day | **No animation** (instant) |
| Keyboard actions (arrows in tabs, Esc) | keyboard | **No animation** |
| Open/close search, bell, user menu panel | daily | enter 140 ms `opacity` + `translateY(-4px)` from the trigger (`transform-origin` at the trigger), exit 100 ms (subtler); custom `cubic-bezier(.2,.8,.2,1)` |
| Department landing: cards on arrival | occasional | one-time `opacity` + `translateY(6px)`, 160 ms, no stagger, no scroll-linked motion |
| Hover / focus on rows and cards | frequent | `background-color` 120 ms; focus ring instant |
| Switch knob (AI agent on/off) | occasional | `transform` 120 ms |
| Loading | rare | static text "Loading…" (no spinner loop) |

Rules kept from the skill's gotchas: only `transform`/`opacity`; never `scale(0)`, no bare `ease`; exits subtler than enters; no looping attention motion; **every animation has a `prefers-reduced-motion: reduce` path in the same CSS (animation/transition none)**.

## #723 AI agents: icons and chat (owner spec 25-26 Nov)
- ui-ux-pro-max `--persist --page ai-agent-chat` (`pages/ai-agent-chat.md`); UX searches: *IME Composition Enter* (cancel the handled Enter, ignore composing and repeats, keep Shift+Enter) -> Enter sends only outside an IME composition; *Persistent Error Messages* (keep the error visible until resolved, inline, not a toast) -> the translated error stays in the thread with a "Try again" button; *Disclaimer* (clearly label AI generated content) -> every answer is labelled; icon domain (Phosphor "regular" weight, decorative icons aria-hidden) -> eight stroke glyphs at one weight, icons aria-hidden because the name is visible.
- Rejected: typing-dots indicator (looping attention motion; "Thinking…" is static text), streaming (the API returns whole answers), thumbs/regenerate (not in the spec).
- Found in the render and changed: the starter chips and a 2-row input left ~150 px for the conversation in the floating window -> chips hide after the first question.
- The owner's ATLAS icon is byte-identical to `web/assets/bed4book-ai-icon.png`; until now ALL agents used it (only the name differed). Now ATLAS keeps it and the other seven are plain SVG in the same frame (dark glass square, red neon edge, bottom wave, white spark) with one glyph each.
