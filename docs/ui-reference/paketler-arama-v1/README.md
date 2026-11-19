# Packages search — owner-approved design v1 (18 Nov 2026)

Owner approved this design on 18 Nov 2026, 07:02 TRT, as the reference for **S1.16 / S1.24 (S1-160, S1-210..215)** and the B2B app header.
Live design canvas (owner's account): https://claude.ai/artifact/4T61h3YgkuPnwkpQs1pr5C

Files (static HTML references, not production code):
- `Main.dc.html` — desktop page: full header, product tabs, selected-flight strip, one-line search card, results with filters.
- `Compact.dc.html` — header after scrolling (72 px).
- `Mobile.dc.html` — 390 px mobile.
- `header-art.png` / `header-art-mobile.png` — rendered from the corporate site's `corporate-site/header-unified.svg` (branch `website/bed4book-corporate`). In the app, use the **SVG itself** and the corporate site's live wave animation, not these PNGs.

Binding rules (owner):
1. **Header identical to www.bed4book.com:** `header-unified.svg` background (left center / auto 100%) on `#09090c`, logo lives in the artwork (never crop or resize it separately). Min-height 144 px desktop, 106 px ≤850, 84 px ≤600. Sticky. Border-bottom `rgba(255,23,40,.18)`. Primary red `#ED101D`, radius 10.
2. **On scroll the header shrinks to 72 px** (same artwork, same proportions), and the full header returns when scrolled back to the top.
3. Nav on the right with a semi-transparent dark backdrop for readability. Global search is an icon button that opens a search box. Bell and the red "AI asistan" button (opens the S1.22 AI panel).
4. Product tabs: Oteller | Paketler | Transfer | Turlar | Uçuşlar. The Packages tab shows the selected-flight strip with "Uçuşu değiştir".
5. One-line search card: Bölge/Otel, Giriş–Çıkış (prefilled from the flight, nights), Misafirler & Oda (max 5 rooms), Milliyet, **İkamet ülkesi** (separate field), Konsept, Para birimi, Ara.
6. Results open downward below the search: filters on the left (price, stars, cancellation, board), sort on the right, package cards with one package price and "Seç".
7. Bracketed texts such as `[Otel adı]` are placeholders. Never ship invented data.
8. UI language follows the S1-072 order (EN/TR/AR/RU, Arabic RTL).
