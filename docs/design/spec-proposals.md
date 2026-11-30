# Proposed modules that are not in the specification (for the owner and the tech lead)

Found while researching global back offices (docs/design/shell-research.md). They are shown on the department landing pages in a **separate, marked section** ("Suggestions, not in the specification"): never counted, never clickable, nothing built. Decide which ones go into the spec (S1.2); the rest stay out.

| Department | Proposed module | Seen in (source, see research doc) | Why it might matter |
|---|---|---|---|
| Product & Contracts | Price list calculation and export (Excel/XML) | SAMO-tour (price lists, export to Excel/XML) | Agents ask for price lists; spec has rate plans but no export |
| Product & Contracts | Scheduled price changes | SAMO-tour (deferred task system for price changes) | Price changes that start on a date without a manual edit |
| Reservations | Automated supplier ordering | Trawex back office ("Automated supplier ordering") | Spec has supplier e-mails under Operations only |
| Finance | Partner and buyer payments | SAMO-tour (payments from partners and buyers), PHPTravels | Spec has credit and ledger, not a payment-receipt screen |
| Finance | Agent commissions and discounts | SAMO-tour (client rewards), Trawex (commissions and markup control) | Spec has margins (Distribution & Pricing) but no agent commission statement |
| Finance | Supplier settlements | PHPTravels (supplier settlements) | Pay-out side of the ledger |
| Finance | Accounting system integration | Trawex, SAMO-tour (1C) | Export to the company's accounting software |
| Management | Branches and branch users | Trawex / Travelopro (multiple branches and users) | Agencies with several offices |
| Integrations | Payment gateway integrations | Trawex, SAMO-tour | Card payment of bookings |
| Reports | Custom report builder | SAMO-tour (report wizard) | Reports not covered by the fixed list |

Honest limit: the sources are vendor pages and third-party guides; none is an authoritative menu tree. Treat each row as a question for the owner, not as a requirement.
