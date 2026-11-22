# BED4BOOK — AI-First Commercial Claims / Binding Specification Audit

Date: 2026-11-21. Scope: `corporate-site/ai-first-solutions.html`, all 15 EN/TR product descriptions. **Verdict: PASS WITH RESTRICTIONS for PREVIEW copy only. Not a live capability certification.**

## Sources actually reviewed
`docs/BED4BOOK_Proje_Sartnamesi.md`; `docs/BED4BOOK_Teknik_Sartname.md`; `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` (S1); `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` (S2); `docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md` (S4); `docs/BED4BOOK_Rebooking_RateRelay_Teknik_Sartname.md`; `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartnamesi.md`; `docs/BED4BOOK_IS_PLANI.md`.

**Important:** Specifications and backlog plans document requirements, not evidence of deployed features. 'IN SCOPE' below does not mean 'LIVE'.

## Product-by-product matrix

| Product | Spec | Claim finding |
|---|---|---|
| Hotel Wholesale | Project §2–4; Technical §4 | IN SCOPE: manual hotel inventory, agency bookings, back office, voucher; live API supply unverified |
| Hotel Contracting | S1.2–1.3 | IN SCOPE: contracts, rates, allotment, Excel; AI negotiation PLANNED |
| DMC Management | S1.1–1.7 | IN SCOPE, CONDITIONAL on onboarding, contracts, role, tenant permissions |
| B2B Marketplace | S1.1, 1.3, 1.13 | IN SCOPE: controlled marketplace, masked upstream identities; rebooking/RateRelay phased |
| Global Distribution | S1.2; S4.2–4.7 | IN SCOPE architecture; actual partner API connections/coverage CONDITIONAL |
| Flight & Charter | S1.17; work plan Phase 8 | PLANNED/CONDITIONAL, DMC default OFF; no proof of live ticketing or GDS |
| Transfer Services | S1.9, S1.23; Phase 7 | IN SCOPE operations; live tracking, AI dispatch and integration PLANNED |
| Tours & Activities | S1.2–1.3, S1.9; Phase 7 | IN SCOPE for tour/guide workflows; live external inventory unverified |
| Static Packaging | S1.16–1.17; Phase 8 | Documented flight/hotel/transfer workflow; CONDITIONAL on operator toggles and rollout |
| Dynamic Packaging | S1.16–1.17; S4 | PLANNED/FUTURE; no live cross-supplier instant repricing guarantee |
| AI & Automation | S1.18–1.22; S2 A1–A4 | CONDITIONAL/PLANNED; paid-only models, approval gates, tenant isolation, operator pricing |
| Technology Solutions | Technical §5–8; S1.12; S4 | IN SCOPE architecture; deployed availability and connectors unverified |
| BED4BOOK Vision | Project §9; S1/S4 roadmap | FUTURE/vision; not all modules launched |
| Technology Licensing | S1.2 Commercial; Project §9 | FUTURE/EXPLORATORY; no launched license offer verified |
| Strategic Partnerships | S1.2 Commercial; S4 | Commercial intention; no named signed partners or live supply substantiated |

## Publication restrictions
1. Keep **preview/planned/conditional** qualifiers; do not change to 'available now' without a deployed feature acceptance test and owner sign-off.
2. S1 tenant isolation, DMC permissions, masked upstream seller identities and operator module toggles are mandatory; do not advertise unrestricted cross-DMC visibility.
3. S2 AI: no free models/BYOK, paid operator-managed router, quota and maximum tier, approval queue; no unrestricted autonomous financial writes or universal AI availability.
4. S1.17 flight/package: DMC default off and contract/package gates; do not promise live GDS, ticketing, instant booking or automatic flight-change repricing.
5. S4 inbound/outbound supplier API, mapping and Hotelbeds test specifications do not prove an active commercial Hotelbeds integration or geographic coverage.
6. Do not promise split payments, stored cards, unconditional hosted checkout, guaranteed commissions or margins without owner-approved payment flow and runtime proof.
7. Named partner relationships, territorial availability, product pricing, legal licensing and actual supplier coverage require owner validation.
8. Automated browser CI is not a substitute for production acceptance, legal review, or screen-reader manual testing.

## Conclusion
The current 15-product EN/TR website describes the specified scope or explicitly future/conditional product directions. Its preview notice states not every AI workflow is live. No unconditional live-feature certification is justified. **Do not merge/deploy solely on this report.**
