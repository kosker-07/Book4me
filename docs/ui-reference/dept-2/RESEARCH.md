# UI-DEPT-2 research: how Sejour, SAMO and Juniper group their menus (27 Nov 2026)

Public pages only (vendor sites, product pages, presentations, listings); no logins. The **spec decides**: this only orders and names things inside the S1.2 / S1.3 departments, it adds or removes no spec item.

| Vendor | Menu group | Screens / content (as published) | BED4BOOK mapping |
|---|---|---|---|
| **Sejour (SAN TSG)** | Contract | accommodation contracting, inventory and calculation, SPO / stop-sale import and export, online contracting | Product & Contracts: contracts and rate plans (form + Excel), allotment, stop-sale, SPO / EB |
| | Reservation | B2B online reservation: price search, daily sales, instant voucher and invoice | Reservations (search, bookings, voucher, proforma) |
| | Operation | transfers, excursions, pre-accounting, tour and pick-up mobile apps | Operations: transfers board, tours board |
| | Tours | tour packages, excursions | Product & Contracts: tours (S1.29); Operations: tours |
| | Invoicing | accounting integrations (SAP, LOGO, ETS, NETSIS, 1C, Exact) | Finance (invoices, ledger); accounting integration stays a post-V1 proposal |
| **SAMO-incoming** | Directories | hotels, transfers, excursions, guides, drivers, buses (guide commission, driver-to-bus link) | Product & Contracts (hotels, transfers, tours) and Operations resources (vehicles, drivers, guides) |
| | Transfer formation | assign bus / driver / guide to transfers | Operations: transfers board, assignment with capacity / overlap |
| | Guides module | tourist lists, sold excursion vouchers, airport programs, hotel departure sheets | Operations: tours (guide sales and guide cash), guest / rooming lists |
| | Online booking (B2B) | partners sell hotels, transfers, extra services in a browser | Search tabs Hotels / Transfer / Tours |
| **Juniper** | Accommodation setup tabs | General · Room types and meal plans · Allotments (base / min / extra / safety / max) · Purchase contracts (costs, supplements, offers, releases, restrictions) · Sale contracts (markup by client / market) · Taxes · Cancellation policies | Hotel detail tabs: rooms and meal plans, allotment + release (#1197), stop-sale, SPO / EB, min stay / child policy / supplements, cancellation policies; markup stays in Distribution & Pricing |
| | Reports | rate sheets, rooming lists | Price list export (Product & Contracts), rooming lists (Operations) |

## What it changes in BED4BOOK (order and names only)
- **Product & Contracts / My Products** lists everything about the hotel product in the order: hotels, room types and meal plans, contracts and rate plans, allotment + release, stop-sale, SPO / EB, min stay / child policy / supplements, cancellation policies, price list export, open for sale, transfer contracts, tours. Items that already work inside the hotel detail open the matching tab.
- **Operations** carries transfers, tours, guest / rooming lists, supplier e-mails, reminders (both roles).
- Vendors keep the contract inside the product group (Sejour "Contract", Juniper "Accommodation setup"); BED4BOOK does the same, so a user never leaves Product & Contracts to change a hotel's price, allotment, stop-sale or offer.

## Sources
- SAN TSG product pages and presentation: https://www.santsg.com/en/ , https://santsg.com/wp-content/uploads/2023/10/SanTSG-Presentation.pdf , https://www.santsg.com/wp-content/uploads/2026/05/2025-SAN-TSG-Presentation-February-2025.pdf
- Capterra / SoftwareAdvice listings of Sejour: https://www.capterra.co.uk/software/1106673/Sejour-Incoming-Agency-Software , https://www.softwareadvice.com.au/software/558850/Sejour-Incoming-Agency-Software
- SAMO-incoming: https://en.samo.ru/incoming.html , https://en.samo.ru/incoming/incomming-info.html?sub=552 , https://en.samo.ru/incoming/addons/item/561.html , https://en.samo.ru/excursion/addons/item/687.html
- Juniper directly contracted accommodation: https://accommodation.ejuniper.com , https://ejuniper.com/en/products/juniper-booking-engine/modules/accommodation/

Limits: the vendor pages are marketing and listing pages; they do not document every screen. Nothing here was verified inside a vendor product.
