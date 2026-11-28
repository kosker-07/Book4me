# UI-0 — Search engine and key screens: design proposal

Task: issue **#576** (UI-0, phase 0 = proposal, no product code).
Spec: issue **#572** *BED4BOOK UI SPECIFICATION v1.2*, §8 (search and multi-supplier reality) and
§9 (how the UI worker starts).
Base measured: `claude/clever-thompson-awnwcc` @ **`baa88f1`** (25 Nov 2026).
Mockups: [`docs/design/ui0-mockups/`](../design/ui0-mockups/) — static HTML/CSS, no `web/` change.

**This is a proposal, not a decision.** Nothing here is built until the owner approves it (§9.3).
Every idea below carries a KEEP / DROP / IMPROVE mark against §1–§8. Two rules from §0 outrank all
of them: *not in this spec = not built*, and the owner decides when this file and the spec disagree.

---

## 0. What the product is, in the words of the spec

BED4BOOK is a **wholesale** platform. Hotelbeds is the first of many suppliers, and a DMC can load
its own contract for the same hotel (§8). So the search screen is not "a booking site". It is a
price comparison over one hotel, many sources, one final price per agency, with the supplier side
of that comparison hidden from the agency forever (§8 "Identity and price rules").

Three constraints shape every screen in this document:

1. **One hotel, one card.** The same hotel can arrive from 20 sources. The buyer must see one
   result, best price in front, offers folded inside (§8 "Results").
2. **Terms before price comparison means anything.** Cancellation and payment terms are mandatory on
   every rate and visible before booking (§8 "Results").
3. **The buyer never learns where the price came from.** No supplier name, no other agency, no raw
   supplier error (§8, §9.4).

---

## 1. Current state at `baa88f1` (measured, not remembered)

I read the code before proposing anything. The gap table in §3 refers to these line numbers.

### 1.1 Search form — `web/app.js:1978` `search()`

| What it has | Line |
| --- | --- |
| Location / hotel-name field, filters **results** only, does not drive the query | `web/app.js:1981` |
| Date range picker backed by `bed4bookDateRange` | `web/app.js:1990` |
| Country of **residence** field, test id `search-residence` | `web/app.js:1990` |
| Room picker `stayRoomPicker(searchRooms, "search")`, max 5 rooms enforced | `web/app.js:1993`, `:1721` |
| Nationality as a one-line summary inside a `<details>`, one value for the family | `web/app.js:1997` |
| Stay capped at 1–60 nights | `web/app.js:2020` |
| A `supplier_test` checkbox that only `system_admin` sees | `web/app.js:2010` |

All labels and validation messages are **hardcoded Turkish** (`"Otelleri ara"`, `"Milliyet: TR"`,
`"Konaklama 1–60 gece olmalı..."`). There is no `t()` call in `search()`.

### 1.2 Results — `web/app.js:2150` `renderOffers()`

| What it has | Line |
| --- | --- |
| One **card per offer**, not per hotel | `web/app.js:2293` (`testid: "result-card"`) |
| Filters: name, category, board, max price | `web/app.js:2155`–`:2200` |
| Sort: price ascending/descending, hotel name | `web/app.js:2135` |
| Pagination by "Daha fazla göster", server-side `page`/`limit` | `web/app.js:2115`, `server/app.ts:514` |
| Cancellation and payment terms printed on every card | `web/app.js:2258`–`:2259` |
| Test-mode chip on supplier offers | `web/app.js:2262` |
| Loading state = one `div` with "Gerçek müsaitlik sorgulanıyor…" | `web/app.js:2060` |
| Empty state = "Bu koşullarda sonuç bulunamadı." | `web/app.js:2224` |

The server already de-duplicates *winners* per rate plan (`server/app.ts:499`), but the browser
still renders one row per offer, so the same hotel appears several times when it has several room
or rate combinations. There is no hotel-level grouping and no photo, stars, or area on the card.

### 1.3 Hotel detail and booking

* `offerDetail()` (`web/app.js:2305`) is a flat list of text lines: room, board, terms, total,
  nightly breakdown, FX. **Not** a hotel page and **not** rate plans grouped by room type.
* `bookingForm()` (`web/app.js:2356`) collects lead guest + other guests + operation note, sends
  `Idempotency-Key: crypto.randomUUID()` (`web/app.js:2358`, `:2455`).
* On `PRICE_CHANGED`, `ALLOTMENT_UNAVAILABLE` or `QUOTE_EXPIRED` the form shows *"Fiyat veya
  kontenjan değişti. Lütfen yeniden arama yapın."* (`web/app.js:2462`). It does not show old → new,
  and it cannot ask for approval, because the server has no re-price endpoint.
* Quote validity is **30 min** (`server/quotes.ts:6` `QUOTE_TTL_SECONDS = 30 * 60`), while §3/§8 say
  15 min. This is a real conflict; see question Q1.

### 1.4 AI Center, header, sidebar

* AI Center: `aiCenter()` in `web/ai-center.js:80` builds a grid `ai-agent-grid` (`:109`) of cards
  with a `role="switch"` toggle (`:170`) and tabs `settings / approvals / runs / rules`
  (`web/ai-center.js:197`–`:234`). Tabs render as browser-default buttons (§1 says this is a bug).
* Header: language buttons live in the **sidebar** (`web/index.html:5` `<div class="lang-switch">`),
  which §2 forbids; `web/header.js:245` only wires them. Theme switch exists in `web/theme.js`.
* Sidebar: `navLabel()` (`web/app.js:664`) prefixes `nav.` onto keys that callers already qualify
  with `department.`, so department labels always fall back to hardcoded Turkish (§2 one-language
  bug). Confirmed earlier in `docs/analysis/I18N_parity_22nov.md`.
* AI icons: `web/ai-agent-icons.js:1` maps cards to **legacy** ids (`YIELD → pricing`,
  `DESK → reservations`, `LEDGER → accounting`, `LINK → integrations`, `CARE → none`) and prints
  bare `ATLAS` / `YIELD`. The `4` is added at render time, not in the data: `'4' + agent.name` at
  `web/ai-center.js:52`, `:68`, `:124`, `:149`, `:171` and `"4" + agent.name` at `web/app.js:464`.
  The owner decision of 25 Nov (#813) keeps visible names bare, so the render-time prefix is the
  defect. Same defect as the one I logged in `docs/analysis/AGENTS_gap.md`.
* Search state is **not** kept: `searchRooms` is a module variable (`web/app.js:168`), and only two
  `localStorage` writes exist in the whole file (table column hiding, `web/app.js:1023`). Nothing is
  in `sessionStorage`.

### 1.5 Server facts that bound the proposal

| Fact | Evidence |
| --- | --- |
| Search is one POST, all suppliers resolved before the response, then sliced by `page`/`limit` | `server/app.ts:499`–`:570` |
| The quote token carries `exp` = price validity, not an inventory hold (comment says so) | `server/quotes.ts:49` |
| Booking revalidates FX and total, and returns `PRICE_CHANGED` with a `reason` | `server/app.ts:655`–`:703` |
| Booking is idempotent by `Idempotency-Key` + request hash | `server/app.ts:804` |
| Package tab already exists: `packagesPanel()` with `pkg-region`, `pkg-dates` | `web/app.js:1740` |
| Search tabs now: Oteller, Paketler, Transfer, Turlar, Uçuşlar | `web/app.js:1935` |

So progressive results (UI-6) and change approval (UI-7) are **server-gated**, exactly as §11 says.
The proposal must not promise them as front-end-only work.

---

## 2. Research — 14 sources, all fetched on 25 Nov 2026

§9.1 asks for at least 10 B2B/wholesale platforms with links. I limited the list to sources whose
public page loaded (HTTP 200) when I checked, so a reviewer can open them. I did not read private
documentation, and I did not copy any vendor wording or screenshots.

| # | Source | Type | What it is worth for §8 |
| --- | --- | --- | --- |
| 1 | [Hotelbeds](https://www.hotelbeds.com/) | bed bank | The first supplier. Its own agent portal separates *search* from *availability confirmation*, which is why our quote is a price, not a hold. |
| 2 | [WebBeds](https://www.webbeds.com/) | bed bank | Multi-brand wholesale; shows that one contract portfolio is resold under several front ends, so the front end must not leak the source brand. |
| 3 | [Expedia TAAP](https://www.expediataap.com/) | travel-agent portal | Agent-facing search with a single net price and commission shown separately; good reference for "one price for the agency". |
| 4 | [Booking.com for Travel Agents](https://travelagents.booking.com/) | travel-agent portal | Strong filter/sort parity with the consumer site, hotel card = photo + stars + area + price + free-cancellation flag. |
| 5 | [RateHawk](https://www.ratehawk.com/) | multi-supplier portal | The closest public analogue of our problem: many suppliers, **one hotel card**, offers inside. Uses progressive loading. |
| 6 | [DidaTravel](https://www.didatravel.com/) | bed bank (Asia) | Rate plans grouped by room type under one hotel; cancellation shown as a short phrase, not a JSON blob. |
| 7 | [HotelHub](https://www.hotelhub.com/) | TMC aggregator | Aggregates GDS + bed banks; its value is normalisation, which is the same de-duplication job we need. |
| 8 | [TravelgateX](https://www.travelgatex.com/) | connectivity / API marketplace | Documents the buyer/seller normalisation model (hotel mapping, rate keys). Useful vocabulary for the mapping gate in §8. |
| 9 | [DerbySoft](https://www.derbysoft.com/) | connectivity | Same normalisation problem at scale; shows why unmapped hotels must be held off sale. |
| 10 | [HotelRunner](https://www.hotelrunner.com/) | channel manager / PMS | Supplier side of the same pipe: how a hotel pushes rates and allotment, which explains low-allotment warnings. |
| 11 | [Cloudbeds](https://www.cloudbeds.com/) | PMS / channel manager | Independent-hotel source of DMC-loaded contracts; shows inventory and stop-sell semantics. |
| 12 | [Vervotech](https://www.vervotech.com/) | hotel mapping | Dedicated hotel-ID matching (GIATA-style). Direct evidence that mapping is a product, not a checkbox. |
| 13 | [D-EDGE](https://www.d-edge.com/) | CRS / distribution | Rate-plan and cancellation policy modelling on the supply side. |
| 14 | [TripJack](https://www.tripjack.com/) | B2B portal (hotel + flight + package) | Shows a package flow that starts from the flight, which matches our "Paketler" tab. |

Also consulted but **not** counted above because the public page returned 403/404 to an
unauthenticated client: TBO Holidays, SiteMinder, Juniper Travel, Amadeus Selling Platform Connect,
Agoda Partners, Sabre Red Workspace. They are well-known platforms; I left them out of the list so
every row is verifiable.

### What the 14 sources agree on

1. **Hotel-level card, offer-level detail.** Nobody shows the same hotel 20 times. (Sources 4, 5, 6.)
2. **Terms are part of the price.** A rate without a cancellation phrase is not shown, or shown as
   "non-refundable". (Sources 4, 6, 13.)
3. **Progressive results.** Show the fast suppliers first, stream the slow ones. (Source 5.)
4. **Filters and sort are sticky.** They survive a search, a detail view and a return. (Source 4.)
5. **Mapping is a gate.** Unmapped hotel = not on sale. (Sources 8, 9, 12.)
6. **One price per buyer.** Mark-up is invisible; the buyer's price is the only price. (Sources 1, 3.)

Points 3 and 5 are **server work** and appear in §11 Phase 2 as such. Points 1, 2, 4, 6 can partly
be done in `web/` once the response carries the fields.

---

## 3. KEEP / DROP / IMPROVE against §1–§8

### 3.1 §1 Brand

| Spec | Mark | What to do | Mockup |
| --- | --- | --- | --- |
| Dark background, red only for active item, main button, alerts | KEEP | Present in `web/styles.css:1` (`--bg:#0b0d12`, `--red:#e30613`). Keep the values. | `search-form.html` |
| Nav uses the flat glass values, calm and static | KEEP | The spec says the panel stays calm; the glass sidebar is corporate-site only, except the search left menu. | `search-form.html` (left rail) |
| No browser-default tabs/buttons/inputs | IMPROVE | AI Center tabs are default beige buttons (§1 says so, and `web/ai-center.js:197` confirms). Restyle from tokens, not one-off inline CSS. | `ai-center.html` |
| Logo untouched | KEEP | `web/assets/header-unified.svg` already carries the canonical logo. Do not touch. | all |

### 3.2 §2 Languages

| Spec | Mark | What to do | Mockup |
| --- | --- | --- | --- |
| EN/TR/AR/RU, full RTL for Arabic | KEEP | `web/i18n.js` has 4 dictionaries; `web/theme-init.js` sets `dir`. Keep. | `search-form-ar.html` |
| One language per screen | IMPROVE | `search()`, `renderOffers()`, `bookingForm()` contain ~40 hardcoded Turkish strings. Every one needs a key. Split per screen so a screen cannot be half-translated. | all |
| Language / theme / logout inside the header user menu, not the sidebar | IMPROVE | Move `<div class="lang-switch">` out of `web/index.html:5`. This is UI-1, already a phase-1 task. | `header-sidebar.html` |
| Never mixed TR/EN in menus and tabs | IMPROVE | `navLabel()` bug at `web/app.js:664`: stop double-prefixing `nav.`. Add the `department.*` keys. | `header-sidebar.html` |

### 3.3 §3 Layout and navigation

| Spec | Mark | What to do | Mockup |
| --- | --- | --- | --- |
| Sidebar order: Panel, Management, Product, Reservations, Operations, Finance, Flights, Commercial | KEEP | Current `operatorDepartments` / `dmcDepartments` (`web/app.js:127`, `:141`) already match. Keep, only fix the labels. | `header-sidebar.html` |
| Search state kept in session storage, per user, cleared on logout | IMPROVE | Nothing is stored today. Save the form + filters + sort under a per-user key. Clear on the logout path. | `search-form.html` |
| Prices valid for the shorter of 15 min and the supplier's validity; then "stale — refresh" | **IMPROVE, blocked** | Quote TTL is 30 min (`server/quotes.ts:6`). The UI cannot shorten it safely without a server change, and it cannot know the supplier's validity because that field is not in the response. Question Q1. | `hotel-detail.html` (stale badge) |
| Own URL per search and booking screen, "open in new window" | IMPROVE | `go()` already writes `?page=` and `?id=` (`web/app.js:718`), so URLs exist. Add a visible "open in new window" button and a hotel id in the URL for detail. | `hotel-detail.html` |
| Tablet: below 1200 px the sidebar collapses to an icon rail, tap opens a drawer | IMPROVE | Today it collapses at 850 px (`web/styles.css:1` media query). Move the breakpoint to 1200 px and add an icon rail. This is UI-8. | `tablet-rail.html` |
| First results in 3–5 s with a visible loading state | IMPROVE, blocked | One POST returns after all suppliers resolve (`server/app.ts:499`). The UI can only show a skeleton; the 5 s promise is server work. Question Q2. | `results-list.html` (skeleton) |
| Packages tab | KEEP | `packagesPanel()` exists (`web/app.js:1740`). Keep it as a tab next to Oteller. | `search-form.html` |

### 3.4 §4 AI in the interface

| Spec | Mark | What to do | Mockup |
| --- | --- | --- | --- |
| AI shown as animated icon only, no "AI" word on buttons | KEEP | `agentIcon()` already renders icon-only (`web/ai-agent-icons.js:14`). Keep. | `ai-center.html` |
| Agent name **inside** the icon, bare display names (`ATLAS`, `YIELD`, ...) | IMPROVE | `agents[]` already holds bare `ATLAS`/`YIELD`, but the UI prepends `4` at render time. Drop the prefix (owner decision 25 Nov, #813) and keep the legacy id mapping in one place with a comment why. | `ai-center.html` |
| Compact square cards, 4+ per row, short info | IMPROVE | Current grid exists but cards carry long text blocks. Cut each card to name, status, pending count, today's cost. | `ai-center.html` |
| ATLAS: floating icon bottom-right, compact 360×480 chat, header icon with badge | IMPROVE | Drawer exists (`createAgentDrawer`, `web/ai-center.js:8`); check size against 360×480 and add the approval badge. UI-4. | `ai-center.html` |
| Errors show the real reason in plain words | IMPROVE | Booking errors collapse into one sentence (`web/app.js:2462`). Split by `err.code` and translate. | `booking.html` (error state) |
| Glass chat, non-modal, text only | KEEP | Drawer is already non-modal. Keep. | `ai-center.html` |

### 3.5 §5 Components and quality

| Spec | Mark | What to do | Mockup |
| --- | --- | --- | --- |
| One design system, CSS variables, no one-off inline styles | IMPROVE | Tokens exist (`web/styles.css:4`) but `app.js` still sets inline styles in places. Nest the token block under one `:root` and forbid inline colour. UI-10. | all |
| Sticky table header, readable at 1366 px | KEEP | `.list` styles exist. Keep. | — |
| Visible labels, inline validation in the user's language, explained disabled state | IMPROVE | Search validation is Turkish-only toast text (`web/app.js:2020`). Move to per-field inline messages through keys. | `search-form.html` |
| Focus visible, AA contrast, 40 px touch targets on tablet | IMPROVE | Focus ring exists (`web/styles.css:1` `:focus-visible`). Audit touch targets on the room picker; some are ~30 px. | `tablet-rail.html` |
| Tablet is first-class, nothing overflows at 1024×768 | IMPROVE | The results card is a 2-column grid (`web/styles.css:1` `.offer`); at 1024 px it already collapses at 850 px only. Add the 1024 px test to UI-8. | `tablet-rail.html` |
| No layout shift, reduce-motion respected | KEEP | `applyMotion()` in `web/header.js:106` already respects motion. Keep. | — |

### 3.6 §8 Search engine (the core of this proposal)

#### Results

| Spec item | Mark | Today | Proposal | Mockup |
| --- | --- | --- | --- | --- |
| One hotel card, best price in front, offers inside | **IMPROVE (build this first)** | One card per offer (`web/app.js:2293`) | Group the client-side by `hotel.id`; the server already returns hotel fields. Card shows the min total across offers; a "N offers" row expands in place. No server change needed for grouping. | `results-list.html` |
| Never show duplicates | IMPROVE | Duplicates visible when a hotel has several wins | Grouping fixes the display. Server-side winner de-dup (`server/app.ts:499`) already handles the pricing side. | `results-list.html` |
| Progressive results, slow supplier never blocks | **IMPROVE, blocked** | Single response after all suppliers | Phase 2 (UI-6) with server streaming. The UI piece that can ship early: a skeleton + "loading more" row that does not shift the layout. | `results-list.html` |
| Card: name, stars, area, photo, lowest whole-stay price, board, cancellation status, low allotment, campaign tags | IMPROVE | Name, location, category, room, board, terms, price | Add photo, stars, area and a one-phrase cancellation badge ("Free until 12 Dec" / "Non-refundable"). Photo and stars need the field in the search response. Question Q3. | `results-list.html` |
| Inside a hotel: rooms → rate plans → price, board, cancellation, payment | IMPROVE | `offerDetail()` is a flat text list | Hotel detail page with room groups, one row per rate plan, terms as two columns. Read-only over the same offers, so it is `web/`-only. | `hotel-detail.html` |
| Unmapped hotel not on sale, operator sees a continuous notice | KEEP (rule) / IMPROVE (UI) | Not visible today | Operator-only banner "N hotels not matched", counts only, no names to agencies. Server must return the count. Question Q4. | `results-list.html` (operator note) |

#### Search form

| Spec item | Mark | Today | Proposal | Mockup |
| --- | --- | --- | --- | --- |
| Destination, dates, up to 5 rooms, adults + children with ages | KEEP | Present (`web/app.js:1993`, cap at `:1721`) | Keep behaviour, restyle into a labelled grid. | `search-form.html` |
| Nationality **and** country of residence as separate fields | IMPROVE | Residence field exists (`search-residence`); nationality is a collapsed summary (`web/app.js:1997`) | Two sibling fields at the same level, both visible. Nationality = one family value, with a helper line that eligibility follows it. Residence stays a separate select. | `search-form.html` |
| Default max stay 21 nights, hotel contract can override | IMPROVE, blocked | Hard 1–60 (`web/app.js:2020`) | Show 21 as the default cap and a note; the per-hotel override needs the contract rule in the response. Question Q5. | `search-form.html` |
| Check-in 15:00 shown as a notice | IMPROVE | Absent | One muted line under the date field. Copy only. | `search-form.html` |
| Phase 1 filters (stars, board, price, area, free cancellation, campaigns) and sort (price, stars, popularity) | IMPROVE | Filters: name, category, board, max price; sort: price, name | Add area, free-cancellation and campaign filters; add stars and popularity to sort. Filtering is client-side over the loaded page, so it inherits the paging limit; document that. | `results-list.html` |
| Map view, saved searches | DROP (phase 2) | Absent | Not built now (§10). | — |

#### Identity and price rules

| Spec item | Mark | Today | Proposal |
| --- | --- | --- | --- |
| Agencies never see supplier or other-agency identity | KEEP | Supplier name is hidden by design; supplier offers carry only a `TEST` chip (`web/app.js:2262`) | Keep. Add a test that no response field named `supplier*` reaches a non-operator DOM node. |
| Price chain, final price only for the agency | KEEP | `money(o.total, o.currency)` only (`web/app.js:2265`) | Keep. Never render `supplierNet` (`server/quotes.ts:44`). |
| DMC sees only its own data | KEEP | Server-enforced | Keep; UI hides, never greys (§3). |
| Currency always shown, FX from stored daily rates | KEEP | `money()` prints currency; `o.fx` is shown only in detail (`web/app.js:2337`) | Keep. |

#### Booking

| Spec item | Mark | Today | Proposal | Mockup |
| --- | --- | --- | --- | --- |
| Price or terms changed → show new price, ask approval; no availability → clear fail, back to search | **IMPROVE, blocked** | One generic sentence, back to search (`web/app.js:2462`) | Server needs a re-price endpoint that returns old vs new plus a new quote. UI then needs an approval panel. This is UI-7. | `booking.html` (change-approval state) |
| Never auto-switch supplier | KEEP | No switching code exists | Keep as a written rule in the booking screen code comment and a test. |
| Booking times out after 15 s at most, no double booking | IMPROVE | No client timeout; button disabled only `finally` (`web/app.js:2468`) | Add an `AbortController` with 15 s, keep the idempotency key across the retry-free path, show "status unknown — check Reservations". Idempotency already exists (`server/app.ts:804`). | `booking.html` (timeout state) |
| Booking button locks on click | IMPROVE | Disabled on submit (`web/app.js:2450`) | Keep, plus a visible spinner and a hard re-enable only on a real answer. | `booking.html` |
| TEST environment banner whenever a test supplier is used | IMPROVE | Only a small `TEST` chip per offer (`web/app.js:2262`) | Add a page-level "TEST ORTAMI" banner when any result is from a test supplier. Copy from §8. | `results-list.html`, `booking.html` |
| Package tab: flight-driven stay, transfers, one price, passenger counter, strictest cancellation | KEEP (phase 2 detail) | `packagesPanel()` exists (`web/app.js:1740`) | Keep the tab. Do not extend it in this proposal; §10 lists the edge cases as owner decisions. | `search-form.html` (tab only) |

#### States every screen must have

| Spec item | Mark | Today | Proposal |
| --- | --- | --- | --- |
| loading, empty, error, slow, partial, offline | IMPROVE | Loading and empty only, in Turkish (`web/app.js:2060`, `:2224`) | One shared state component, six states, all through keys. "Partial" and "slow" cannot be real before streaming, so they ship with UI-9 after the server work. |

### 3.7 §9.4 — must NOT do (checked against my own proposal)

| Forbidden | Checked |
| --- | --- |
| Invent business rules | No rule added. Every rule quoted comes from §3, §8 or the code. Open items are questions, not decisions. |
| Show supplier or other-agency identity | No mockup shows a supplier or an agency name. Operator-only notes show counts. |
| Show raw supplier errors | Error states in the mockups use plain words + code, never a supplier body. |
| Cache prices beyond validity | The state-keeping proposal stores the **form**, not the prices. Price rows are re-fetched. |
| Add out-of-spec features before approval | Map, voice, saved searches, live sync are absent and marked DROP/phase 2. |

---

## 4. Mockups

Static HTML/CSS in [`docs/design/ui0-mockups/`](../design/ui0-mockups/). They are **reference
pictures**, not product code: no import from `web/`, no build step, open them directly in a browser.
Each file names its spec sections in a comment at the top.

| File | Screen | One language | Notes |
| --- | --- | --- | --- |
| `index.html` | Index of the set | TR | Links + what to look at in each |
| `search-form.html` | Search form | TR | Separate nationality / residence, 15:00 notice, packages tab, room picker |
| `search-form-ar.html` | Same, Arabic RTL | AR | `dir="rtl"`, mirrored chevrons, logical insets |
| `results-list.html` | Results list | TR | One hotel card + folded offers, cancellation badge, skeleton row, TEST banner |
| `hotel-detail.html` | Hotel detail | EN | Room groups, rate plans, cancellation + payment columns, stale-price badge |
| `booking.html` | Booking + lock/timeout/change | TR | Locked button, timeout state, old → new approval panel |
| `ai-center.html` | AI Center | EN | Compact card grid, bare names in icons, no default tabs, badge on header icon |
| `header-sidebar.html` | Sidebar + header | TR | Department order, language/theme/logout in the user menu, tablet rail |
| `tablet-rail.html` | Tablet 1024×768 | EN | Collapsed icon rail, 40 px targets, nothing overflows |

Screens use the real tokens from `web/styles.css` (`--bg`, `--card`, `--red`, `--line`, `--muted`)
so a reviewer sees the brand, not a mock brand. Agent names use the bare display form (`ATLAS`,
`YIELD`, `DESK`, `SCOUT`); the mockups do not draw the logo.

---

## 5. Slice plan (what the tech lead could turn into tasks)

Order follows §11 (phase 1 first, phase 2 after approval). I add the server dependency in brackets so
nobody schedules a front-end-only task for a blocked item.

| Slice | Screen work | Server dependency | Blocked? |
| --- | --- | --- | --- |
| A | Results: group by hotel, best price in front, offers inside | none (hotel id + totals already returned) | No |
| B | Search form: nationality + residence separated, 15:00 notice, per-field inline errors, all strings through keys | none | No |
| C | Hotel detail page: room groups, rate plans, terms columns | none (uses the offer payload) | No |
| D | Booking screen: 15 s client timeout, lock, "status unknown", per-code errors | none (idempotency exists) | No |
| E | AI Center restyle, bare names, compact grid, badge | none | No |
| F | Header user menu holds language/theme/logout; sidebar label keys fixed | none | No |
| G | Tablet 1200 px rail + drawer, 1024 px overflow test | none | No |
| H | Stale-price badge with real validity (15 min vs supplier) | offer validity in response + TTL decision | Q1 |
| I | Change approval old → new | re-price endpoint | Q6 |
| J | Progressive results + partial/slow states | streaming search | Q2 |
| K | Photos, stars, area, campaign tags on cards | fields in search response | Q3 |
| L | Unmapped-hotel operator notice | unmatched count in response | Q4 |
| M | 21-night default cap with contract override | contract rule in response | Q5 |

Slices A–G are `web/`-only and can be scheduled now. They are also the ones the mockups show in
most detail.

---

## 6. Questions for the owner

Each question is a decision I must not make (§0, §9.4).

* **Q1 — Quote validity: 15 or 30 minutes?** §3 and §8 say the shorter of 15 min and the supplier's
  validity; `server/quotes.ts:6` uses 30 min. Options: (a) keep 30 min and show 30 in the UI,
  (b) shorten the server TTL to 15 min, (c) show 15 min as a UI-only warning while the token lives
  30 min. I recommend (b) if the supplier validity is unknown, because the token is a price, not a
  hold (`server/quotes.ts:49`).
* **Q2 — Progressive results: which suppliers stream first?** The spec says "first results in 3–5 s".
  Do we define a fast tier (own contracts) and a slow tier (external API), or do we stream whoever
  answers first? This decides the loading skeleton's behaviour.
* **Q3 — Card media:** may the UI show a hotel photo and star rating that come from a **supplier**
  feed? §8 forbids supplier *identity*, not supplier *content*. If the photo may only come from our
  own contract, some hotels will have no photo; is a placeholder acceptable?
* **Q4 — Unmatched hotels:** the operator sees "N hotels not matched". May the operator also see
  which ones, given that an unmatched hotel has no contract of ours? I assume yes (operator only),
  but §8 says the agency must never see it, so I want the operator side explicit.
* **Q5 — 21-night default:** is 21 nights a hard default, or a soft default the user may exceed when
  a contract has no rule? Today the UI allows 60 (`web/app.js:2020`).
* **Q6 — Change approval:** when price or terms change between search and booking, may the UI
  re-price automatically and show old → new, or must the user run the search again? §8 says "show
  the new price and ask the user to approve", which needs a re-price endpoint. Confirm the endpoint
  is in scope for UI-7.
* **Q7 — Cancellation badge wording:** one phrase per language ("Free cancellation until 12 Dec" /
  "Non-refundable"), or the full policy text on the card? I propose the phrase on the card and the
  full policy on the detail page, because §5 asks for scannable cards.
* **Q8 — Language of the mockups:** I wrote TR screens for the buyer flow and EN for the AI Center
  and tablet, plus one AR RTL screen. The PR screenshots later need TR, EN, AR, RU, desktop, tablet,
  light and dark (§11). Is a per-screen single language acceptable for the **proposal** stage
  (one language per screen, as §2 requires), with the full matrix only in the implementation PR?

---

## 7. Screenshots and the language matrix in this proposal

§9.2 asks for screenshots **or** HTML mockups; I chose HTML mockups. The mockups are single-file,
self-contained CSS, so a reviewer can resize to 1024×768 and switch `data-theme` to see the light
theme. I did not produce the full §11 screenshot matrix (TR/EN/AR/RU × desktop/tablet × light/dark)
because that matrix belongs to an implementation PR, and this stage has no product code to
screenshot. Question Q8 asks the owner to confirm that reading.

---

## 8. Summary for the tech lead

* The three real defects at base: **one card per offer** instead of per hotel, **hardcoded Turkish**
  in the whole search/booking path, and **no state keeping**. All three are `web/`-only.
* The two promises that cannot ship in `web/` alone: **progressive results** and **change approval**.
  Both are phase 2 and both need server fields or endpoints (Q2, Q6).
* The single cheapest high-value slice is **A** (hotel grouping): the response already has every
  field it needs.
* Two spec-vs-code conflicts to settle before coding: **15 vs 30 min** quote validity (Q1) and
  **21 vs 60 nights** (Q5).
* No `server/`, `web/`, migration or env change is in this PR.
