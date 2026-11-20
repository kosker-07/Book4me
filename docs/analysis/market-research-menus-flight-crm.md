# Market research — menus, flight, CRM

- Issue: [kosker-07/Book4me#199](https://github.com/kosker-07/Book4me/issues/199)
- File name in the latest owner note: `docs/analysis/market-research-menus-flight-crm.md`
- File name in the original issue: `docs/analysis/grok-market-research.md` (same document; committed under the 20 Nov owner path below)
- Author: Grok (research only). No product code.
- Read on: 2026-11-20
- Method: public vendor pages, help centres, PDF guides, and official training narration. Login-gated screens were not opened. A row is **verified** only when the source names the section. Anything inferred from a module list, or heard in a training video without a screenshot, is marked **unverified as a menu label**.

## How to read this

Bedbanks and DMC systems do not share one menu. Three shells show up again and again:

1. **Supplier extranet** — rates, allotment, content, incoming bookings, finance. Used by hotels.
2. **Buyer / agent site** — search by product, then bookings, account, support. Used by agencies.
3. **Operator back office** — catalogue, clients, suppliers, operations, finance, reports. Used by DMCs and tour operators (Juniper, Tourplan, Lemax, Travel Compositor).

BED4BOOK sits in shell 3 and also resells shell 2. Copying a bedbank's agent homepage as the whole back office would hide contracting, credit and operations.

---

## 1. Back-office menus by department

| Company | Who the screen is for | Top-level groups found in public sources | Menu-label confidence | Source |
|---|---|---|---|---|
| HBX Group / Hotelbeds — MaxiRoom | Hotel supplier | Rates & availability; hotel content; bookings; reports; finance; contacts. Also described: interactive calendar, content manager, mass update, global dashboard (today's arrivals, bookings, cancellations, competitor comparison) | Capability list is vendor-published. Click-path labels are **unverified** (login-gated) | [Hotelbeds partner extranet](https://discover.hotelbeds.com/products-and-services/services-for-suppliers/partner-extranet) |
| HBX Group / Bedsonline | Travel agent | Search; sort & filter; hotel compare; shopping cart & cross-sell; notification centre; **Bookings** panel (change nights, rooms, names, board, guest allocation, agent reference; special request; open a help-desk ticket) | Section names are in the public agent PDFs. A full department tree is **not** published | [Booking engine guide (PDF)](https://cdn.hotelbeds.com/evolution/cms/prod/public/downloads/a_guide_to_the_premier_booking_engine_en_0_8.pdf), [Self-manage bookings (PDF)](https://cdn.hotelbeds.com/evolution/cms/prod/public/downloads/An%20Introduction%20To%20Self-Managing%20Your%20Bookings%20With%20Bedsonline.pdf) |
| WebBeds | Split by role, not one menu | **WebBeds Central** (supplier): rates, inventory, offers, incoming reservations; chain users see multi-property bookings and performance. **Parity Monitor**: submit and track price-discrepancy reports. **Booking site**: agent marketplace. Reporting called out separately: self-service by brand / country / city / sales market, plus Power BI on creation date vs arrival | Portal split is verified. In-app item names beyond those phrases are **unverified** | [Login doors](https://www.webbeds.com/login/), [Supplier support](https://www.webbeds.com/suppliers/support/), [Solutions / BI](https://www.webbeds.com/suppliers/solutions/) |
| RateHawk (Emerging Travel Group) | Travel agent | Help centre groups: **Bookings, Payments, Special tools, Account settings, Support, Loyalty program**. In-product names from the vendor: **Orders** (filters + Excel), **Reporting** (one payment link for several services), **Selections** (site header), **Loyalty program** tab, **Contract settings → General** (voucher logo) | Help categories and the named sections are verified. A single screenshot of the whole header was **not** captured | [Help centre](https://help.ratehawk.com/en/), [Orders / Excel](https://blog.ratehawk.com/how-to-download-an-excel-report/), [Account extras](https://blog.ratehawk.com/additional-features-of-the-ratehawk-account/), [Selections](https://blog.ratehawk.com/updated-selections/), [Loyalty](https://help.ratehawk.com/en/articles/12672745-loyalty-program-page), [How-to video, Reporting](https://www.youtube.com/watch?v=xko-wiKJtKc) |
| TBO Holidays | Travel agent | From official 2025 training narration: homepage product search; **Queues → Bookings**; **Admin → Create user / All users**; **Account → Invoice & payment history** (Excel); **TBO wallet** (transactions, pending, add money, limits); **TBO+ rewards**; **Support → My queries**. Request types: amend booking, special request, booking issues, other (rewards, technical, account) | Spoken UI, not a published sitemap. Treat labels as **verified from narration**, layout **unverified** | [Agent backend](https://www.youtube.com/watch?v=8iTOh4uPCkM), [Manage bookings](https://www.youtube.com/watch?v=xdUXRWa8sXg), [About / ledgers](https://www.tboholidays.com/aboutus.htm) |
| Juniper (intranet / back office) | DMC / bedbank operator | Back office configures **customers, internet users, business rules** (markups, commissions, taxes). Products sit beside it: own contracting + external suppliers. Distribution channels are a separate column (B2B, B2C, B2E, call centre, XML, white label). Add-on modules, not one fixed tree: **Accounting** (client receipts, supplier payments), **Branch offices / GSA** (shared credit, branch commission, agents, invoices, reports), **Corporate** (departments, cost centres, policies, approvals), **KPI**, **Smart Booking Engine** | Module map is vendor-published. The literal intranet menu is **unverified** | [Accounting](https://ejuniper.com/en/products/juniper-booking-engine/modules/accounting/), [Corporate](https://ejuniper.com/en/products/juniper-booking-engine/modules/corporate/), [Accounting webinar](https://www.youtube.com/watch?v=3RjoeEYFBPs), [Branch offices webinar](https://www.youtube.com/watch?v=DKnr-QueW44), [Smart booking engine webinar](https://www.youtube.com/watch?v=R9Q8d2CFEM4) |
| Juniper Supplier Tools | Accommodation supplier / bedbank looking into Juniper | Three sections only: **Home** (dashboard: top destinations and hotels, market share, share of clients), **Accommodation mapping**, **Market share report** | Verified | [Supplier Tools](https://supplier-tools.ejuniper.com/) |
| Expedia TAAP | Travel agent | **TAAP menu**: reports, manage agents, incentive plan. Homepage tools: notification centre, rewards (US), travel-agent tools (**Manage quotes**, trips, custom itineraries), **agency dashboard** (tier + booking reports). Toolbar: **Trips** | Verified from Expedia's own training video | [TAAP in 10 minutes](https://www.youtube.com/watch?v=nLIUB6LPfx8), [FAQ: reports](https://taapacademy.expediagroup.com/faq) |
| Tourplan NX | Tour operator / DMC | Sold as integrated modules, not a published nav dump: **product, quoting, reservations, operations, accounting & finance**, plus web/XML channels (NX, hostConnect, webConnect). Channel control can be by **agent, branch, department**. **CRM** is a setup area on the passenger. Accounts: AR, AP, GL; read-only **accountConnect**. Operations: supplier confirmation portal, resource assignments (guides, vehicles, drivers) | Module groups verified. On-screen menu order **unverified** | [Products](https://www.tourplan.com/products/), [NX 2.5](https://www.tourplan.com/nx-version-new/), [CRM manual](https://usermanuals.tourplan.com/v2/Content/NX%20System%20Setup/B-Code%20Setup/K-CRM/CRM%20System%20Setup.htm) |
| Lemax GO | Tour operator / DMC | Explicit workflow groups: **Create, Sell, Operate, Settle, Report**. Create = catalogue, pricing, customers & suppliers. Sell = search & book, itineraries & quotes, **CRM & communications**, flights. Operate = operational dashboard, supplier inquiries & confirmations. Settle = customer invoices, supplier cost, reconciliation, **profit & margin** | Group names verified | [Packages](https://lemax.net/go/packages/), [Launch note](https://lemax.net/news/introducing-lemax-go/), [Multi-day OS](https://lemax.net/go/multi-day-tour-os/) |
| Travel Compositor (Travelsoft) | Operator back office, incl. TMC edition | More than 20 named modules: CMS, business intelligence, mail & WhatsApp marketing, quote repricing, rebooking, finances, data, contract inventories, extranet, campaigns, promo codes, operations, marketplace, rewards & affiliations, users & companies. Business-travel add-ons: approvals, expenses, policies, budgets per user | Module list verified via trade press quoting the vendor. Live nav order **unverified** | [Travolution, 10 Jul 2024](https://www.travolution.com/en/article/travel-compositor-launches-tech-solution-for-tmcs) |
| Travelgate | Buyer and seller connectivity hub | Top menu items documented: **Connections → My Connections**; **Monitoring → Stats** and **Logging**; **Solutions → Inventory**. Buyer/Seller view switch. Stats tabs: **All, Search, Quote, Book, Cancel, Other**. Inventory extranet has a **booking list** | Verified in current docs | [Stats](https://docs.travelgate.com/kb/platform/app-features/monitoring-tools/stats/stats-details), [Logging](https://docs.travelgate.com/kb/platform/app-features/monitoring-tools/logging/logging-details), [Connections](https://docs.travelgate.com/kb/platform/app-features/connections/my-connections/managing-connections/connections-details) |
| Sabre Mosaic Agency Workspace (formerly Red 360) | Retail / TMC agent | Not departments. One workspace over **air** (NDC, LCC, traditional), **lodging, car, rail, tours, private content**, one PNR. Sabre Central still files Red Apps under categories such as Air, Lodging, CRM / Marketing | Content groups verified. This is a selling desktop, not a DMC back office | [Agency Workspace](https://www.sabre.com/agency-mosaic/experience-suite/agency-workspace/), [Red Apps](https://central.sabre.com/marketplace/samProductList?type=sabre-redApp&label=Sabre%20Red%20Apps) |
| Paximum (SAN Tourism, Antalya) | B2B marketplace | Public product modules, not a back-office tree: **Hotel, Dynamic package, Flight, Car rental**. Distribution models named separately: B2B, white label, XML/API, static contract | Modules verified. Department menu **unverified** — not published | [B2B modules](https://www.paximum.com/tr/b2b-modulleri/) |

### What the menus have in common

- **Product first on the agent site** (hotel, air, transfer, car). Department shows up one level down: Queues/Bookings, Account, Admin, Support.
- **Department first on the operator system**: catalogue, clients, suppliers, operations, finance, reports. Lemax is the clearest public example (Create / Sell / Operate / Settle / Report). Juniper and Tourplan use the same split but sell it as modules.
- **Finance is never only "invoices".** Agent portals show wallet, credit limit, ledger and Excel sales reports (TBO, RateHawk orders, Bedsonline bookings). Operator systems add supplier payments and margin (Juniper Accounting, Lemax Settle, Tourplan AR/AP/GL).
- **Support sits on the booking**, not in a separate CRM: Bedsonline "open a ticket" from Bookings; TBO "booking issues" and "my queries".
- **Connectivity hubs** (Travelgate) menu by connection and by funnel step (search → quote → book → cancel). That is an operations menu, not a sales menu.

---

## 2. Flight — charter, scheduled net fares, and analysis tools

### How a B2B seat is actually sold

| Form | What the agent sees | Who holds the risk | Source |
|---|---|---|---|
| Published / scheduled | Same fare a consumer can find. Filed and shown through a GDS or the airline site | Airline. Agent earns commission or a service fee | [Perk, consolidator vs published](https://www.perk.com/blog/differences-between-consolidator-and-published-fares-for-business-travel/), [eazyPNR](https://www.eazypnr.com/resources/how-travel-agents-access-wholesale-airfares.html) |
| Consolidator net (private) | Net fare only inside the consolidator's agency login. Agent adds markup. Often issued on the agent's behalf | Consolidator contract with the airline. Public sites do not show the net | [eazyPNR](https://www.eazypnr.com/resources/how-travel-agents-access-wholesale-airfares.html), [TripGic](https://www.tripgic.com/playbook/flight-consolidator/) |
| Bulk vs IT | Bulk = a block at a fixed net. IT (inclusive tour) = a net that may be sold only inside a package, not as a naked ticket | Consolidator or tour operator | [TripGic](https://www.tripgic.com/playbook/flight-consolidator/). The claim that these are specifically ATPCO Category 35 is **secondary** — it comes from a consolidator blog, not an ATPCO manual opened for this note: [CEOFLIGHTS](https://www.ceoflights.com/blog/consolidator-fares-explained-2026/) |
| NDC and LCC inside a B2B desktop | Same screen as traditional GDS air, but the source is the airline's NDC or a low-cost direct connect | Airline; content rules differ from a filed fare | [Sabre Mosaic Agency Workspace](https://www.sabre.com/agency-mosaic/experience-suite/agency-workspace/) |
| Series / allotment / fixed departure (charter-like) | Agent buys one seat from a block the operator already holds. Dates are fixed. Conditions are strict (often non-refundable) | The operator who pre-held the seats, not the agent | [eazyPNR, route 2](https://www.eazypnr.com/resources/how-travel-agents-access-wholesale-airfares.html) |

Charter in leisure B2B (Turkey and similar markets) is usually the last row, not a GDS fare. The seat is an allotment on a flight the operator controls, then sold alone or inside a package. Scheduled net is the consolidator or NDC row: live airline inventory, private price.

### What the named platforms publish about air

| Platform | Scheduled / net | Charter or series | Notes | Source |
|---|---|---|---|---|
| Paximum Flight | Yes. IATA-aligned, GDS plus direct airline, real time | **Yes, stated.** "Tarifeli ve charter uçuşları" (scheduled and charter) sold in real time | Strongest public statement in this set that both sit in one module | [Paximum B2B modules](https://www.paximum.com/tr/b2b-modulleri/) |
| TBO Air | Yes. LCC and full-service, real-time book, local payment methods | **Unverified.** Marketing pages reviewed do not say charter or series | Hotels + air from one account is the published pitch | [TBO backoffice marketing](https://tbohbackoffice.tboholidays.com/), [About](https://www.tboholidays.com/aboutus.htm) |
| RateHawk | Vendor claims air tickets in the same system as hotels | **Unverified** for charter | Finance models that are documented (net, gross+commission, net with gross on the invoice) are written for hotel orders. Do not assume they apply unchanged to air | [TrustRadius, vendor text](https://www.trustradius.com/products/ratehawk/details), [Finance models](https://blog.ratehawk.com/types-of-ratehawk-finance-models/) |
| Sabre Mosaic Agency Workspace | Traditional + NDC + LCC in one workspace | Charter blocks **not** described | Selling desktop, not an allotment system | [Sabre](https://www.sabre.com/agency-mosaic/experience-suite/agency-workspace/) |
| Hotelbeds / Bedsonline | **Not found** in the sources opened | **Not found** | Public guides cover hotels, cart cross-sell, experiences and mobility language. Do not treat them as a flight consolidator on this evidence | Bedsonline PDFs linked in section 1 |
| WebBeds | **Not found** for scheduled air | **Not found** | Public buyer pitch reviewed is hotels plus ground, transfers and activities | [WebBeds solutions](https://www.webbeds.com/suppliers/solutions/) |
| Lemax | Ticket **import** from Amadeus / Galileo on all packages. **Direct flight booking** only on Horizon and Atlas | Charter allotment **not** described | Flight is a line on the booking, then operations and margin | [Lemax packages](https://lemax.net/go/packages/) |
| Travel Compositor | Airline connectors listed on a commercial page include Galileo, Sabre, Amadeus, Mystifly, AerTicket and others | Charter **not** named on the page reviewed | Connector list, not a fare-type model | [TC models](https://solutions.travelcompositor.com/new-models) |

### Analysis tools (price, schedule, aircraft)

These are **not** inside the bedbank menu. Operators buy them beside the booking system.

| Tool | What it is actually used for | Source |
|---|---|---|
| Cirium Diio — Schedule Summary | Aggregate schedules: marketing airline, operating airline, origin, destination, **equipment type**, service type, period. Built for trend and compare | [Cirium help](https://helpdesk.cirium.com/s/article/8691471942683-New-Diio-Schedule-Summary-Report-and-Homepage) |
| Cirium Diio Mi | Schedules from ~900 airlines' SSIMs, plus ticketing / traffic, for demand, fares, capacity and route planning | [Diio sources](https://helpdesk.cirium.com/s/article/360039677231-Diio-Mi-SRS-Analyser-Data-Sources), [AltexSoft on Cirium](https://www.altexsoft.com/blog/cirium/) |
| Cirium Core fleet | Tail-level fleet: configuration, engines, lessor, stored vs in service. This is the aircraft file, not a fare | [AltexSoft](https://www.altexsoft.com/blog/cirium/), [Cirium market slides, Mar 2026](https://www.airlineeconomicsplus.com/public/uploads/PDFS/2026-tokyo/global-market-outlook-cirium.pdf) |
| OAG | Named as the other global schedule database. No product tour was opened; do not invent report names | [AltexSoft](https://www.altexsoft.com/blog/cirium/) |
| ATPCO | Fare filing layer. Published fares are what GDS and metasearch show. Private net sits outside that public display | [AltexSoft](https://www.altexsoft.com/blog/cirium/), [Perk](https://www.perk.com/blog/differences-between-consolidator-and-published-fares-for-business-travel/) |
| Travelgate Stats | Not an airline tool. Closest in-platform funnel: counts by **Search, Quote, Book, Cancel** per connection | [Stats](https://docs.travelgate.com/kb/platform/app-features/monitoring-tools/stats/stats-details) |

**Unverified / not opened:** ForwardKeys, IATA DDS/PaxIS, ch-aviation, ExpertFlyer, Seats.aero, ARC MarketShare. They are widely used in the trade, but this note does not cite them because a primary page was not read on 2026-11-20.

### Fields worth storing when charter and scheduled net share one screen

Synthesis for BED4BOOK, not a vendor feature:

- Fare type: published, private net, NDC/LCC, series/charter allotment, IT (package-only).
- Marketing carrier vs operating carrier vs who issues the ticket.
- Equipment, when the source has it. Charter blocks often do not.
- Live availability vs remaining allotment, plus release / ticketing time limit.
- Refund, name change, and whether the fare may be sold without a hotel.
- Net, markup, gross, and tax. Do not reuse the hotel net/gross toggle without a separate rule. RateHawk's published finance models are hotel texts.

---

## 3. CRM — what travel-trade systems actually track

"CRM" in this trade is three different products. Vendors rarely put all three in one menu.

| Need | Where it actually lives | What is tracked | Source |
|---|---|---|---|
| Agency profitability | Operator finance, not the agent login | Lemax: profit & margin, **planned** on Compass and **actual** on Horizon/Atlas; supplier cost vs customer invoice. Tourplan: travel revenue and cost recognition, actual vs expected/budgeted tour analysis, package performance, AR/AP/GL. Juniper KPI: revenue, profit, bookings, cancellations, top clients and suppliers | [Lemax packages](https://lemax.net/go/packages/), [Tourplan products](https://www.tourplan.com/products/), [Juniper KPI (ES)](https://ejuniper.com/es/products/juniper-booking-engine/modules/kpi) |
| Agency account (not the same as profit) | Bedbank agent menu | TBO: online ledger, invoices, credit notes, Excel sales report, wallet and credit limit. RateHawk: Orders Excel (stay, status, payment period, guest, city) and a Reporting screen for client payment links. Bedsonline: bookings self-service, not a P&L | [TBO about](https://www.tboholidays.com/aboutus.htm), [RateHawk Excel](https://blog.ratehawk.com/how-to-download-an-excel-report/), Bedsonline PDFs in section 1 |
| Search → book | Connectivity BI, not CRM | Travelgate Stats tabs are Search, Quote, Book, Cancel, Other, per connection. Juniper Smart Booking Engine "analyzes the behaviour of requests received from agencies" and applies rules. That is traffic control, not a salesperson's pipeline | [Travelgate Stats](https://docs.travelgate.com/kb/platform/app-features/monitoring-tools/stats/stats-details), [Smart Booking Engine webinar](https://www.youtube.com/watch?v=R9Q8d2CFEM4) |
| Follow-ups | Advisor / DMC CRM | Lemax: every inquiry has an owner and a follow-up; email sits on the booking. Travefy: tasks and automations (pre-departure, welcome home), pipeline, unanswered forms, unpaid invoices. Tourplan: emails from chosen addresses imported and linked to the booking; consultants see them on the landing page | [Lemax multi-day OS](https://lemax.net/go/multi-day-tour-os/), [Travefy Contacts](https://travefy.com/products/crm), [Tourplan NX 2.5 email import](https://www.tourplan.com/nx-version-new/) |
| Complaints / cases | Ticket on the booking | TBO: booking issues, special requests, and "my queries" (rewards, technical, account) with status. Bedsonline: help-desk ticket opened from the Bookings panel, stated as higher priority than email or phone. Tourplan CRM manual does **not** describe a complaint object; it stores passenger facts (contact, passport, loyalty, diet) | [TBO manage-bookings video](https://www.youtube.com/watch?v=xdUXRWa8sXg), [Bedsonline self-service PDF](https://cdn.hotelbeds.com/evolution/cms/prod/public/downloads/An%20Introduction%20To%20Self-Managing%20Your%20Bookings%20With%20Bedsonline.pdf), [Tourplan CRM](https://usermanuals.tourplan.com/v2/Content/NX%20System%20Setup/B-Code%20Setup/K-CRM/CRM%20System%20Setup.htm) |
| Retail advisor CRM beside the GDS | Separate subscription | Travefy profiles hold trips, forms, emails, notes, loyalty, commission pipeline. Fora keeps inquiry and booking in the host's own portal, including supplier invoices. Neither is a bedbank | [Travefy](https://travefy.com/products/crm), [Fora vs Travefy](https://www.foratravel.com/join/resources/fora-crm-vs-travefy-crm) |

### Gaps called out by the task

- **Search-to-book as a CRM metric is mostly absent.** The public systems that count searches are connectivity monitors (Travelgate) or booking-engine rule engines (Juniper). Advisor CRMs start at the inquiry or the quote, after a human is involved. A BED4BOOK "CRM" screen should not pretend a bedbank search log is a client record.
- **Agency profitability is a booking-file number** (sell − cost − tax, planned vs actual), produced by Lemax and Tourplan. Agent portals of Hotelbeds, WebBeds, TBO and RateHawk publish ledgers and commission, not the agency's own margin, because the bedbank does not know the price the agent charged unless the agent typed a markup (RateHawk resale price / Shift+R; TBO "control your own markups").
- **Complaints are tickets with a type**, tied to a locator. None of the bedbank sources describe a full case lifecycle (SLA, root cause, supplier recovery). **Unverified:** whether TBO or Hotelbeds store complaint reason codes beyond the request types named above.

---

## 4. Implications (research, not a build)

If the back office is grouped the way these operators publish their own systems, the top level looks like Lemax, not like a bedbank homepage:

1. **Sell** — search by product (hotel, flight, transfer, package). Flight results carry a fare-type badge.
2. **Bookings** — queues, amend, ticket, voucher. Complaints open here.
3. **Catalogue** — own contracts and external suppliers. Separate from the agent search.
4. **Clients** — agency, branch, credit, markup rules. Passenger CRM (passport, diet) is a child of the booking, as in Tourplan, not a second product.
5. **Pipeline** — inquiries, owner, follow-up. This is the only piece that is really "CRM".
6. **Finance** — client invoices, supplier payments, wallet/ledger, planned vs actual margin.
7. **Traffic** — search / quote / book / cancel, copied from Travelgate Stats, kept out of the CRM.

No menu above was copied from a logged-in account. Where a cell says unverified, do not treat it as a specification.

## Sources not used as proof

Third-party comparison blogs (for example Travora Hub's RateHawk / Hotelbeds / WebBeds / TBO table, and generic "best CRM" roundups) were read only as pointers. Figures in those posts are not repeated here. Inventory counts and client counts were left out on purpose: vendors count hotels differently, and they were not needed for menu, fare type, or CRM scope.
