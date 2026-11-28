# SITE-HERO-1 (#1411): Skills used

**ui-ux-pro-max** (UX domain, searched before writing the panel): *Form Labels* (every field has a visible label, no placeholder-only inputs), *Error Messages* (`role=alert` for the missing-input and bad-e-mail text), *Preserve Input After Failed Submit* (a failed send keeps every typed value; the form comes back as typed), *Touch Spacing* (>= 6-8 px between chips and buttons, chips 34 px high, fields 36 px).
**taste-skill house rules applied:** one section per screen (the hero is exactly one screen at 1440x900 and 1366x768), equal left and right content edges, no caption under visuals, the live design is kept (no new hero design, no new header).
**design-motion-principles:** no new motion was added. The panel has no animation; the existing globe rotation and header ribbon are untouched. The Technology sub-options only show/hide (no re-render, focus is kept).
**bed4book-seo:** the skill is not installed in this environment; notes below are done by hand.

## What changed (and what did not)
- Header, logo, menu order, TR/EN button, "B2B Giris": **byte-identical** to the base (test: sha256 of the `<header>` markup).
- Hero: headline (smaller) | globe (centre) | **Partnerimiz Olun** (right). The sentence "Talebinizi yazin, agent islemi hazirlasin. Siz onaylayin, BED4BOOK isi yapsin." is removed in TR and EN.
- Hakkimizda moved to the bottom (menu link still reaches it). "Global Baglanti Agimiz" removed completely (section, its script hooks are guarded). No sitemap exists in base, so there was no sitemap entry to remove.
- Cozumler: title unchanged; card texts now only claim V1 scope (hotel, DMC / sub-agency, transfer, tours, finance tracking, basic AI with the approval queue; flights and the "new markets distribution" claim are gone).
- Panel "Partnerimiz Olun" (TR / EN "Become a Partner" / AR / RU): who you are -> what you need -> contact -> send. Sends the PR #1261 contract (`type` reservation|technology|both, `details.needs`, `contact`, `language`); if the endpoint is missing or fails the visitor gets a ready e-mail and keeps every typed value.

## SEO notes (by hand)
No new pages, no URL change, `<title>` / description untouched, one `<h1>` situation unchanged (the page uses `h2` for the hero headline in the live design; not changed because the owner forbade design changes). Removing the Global network block removes ~1.2 KB of text and one JSON-free section; no structured data existed for it. Language: the live page has only TR/EN switching via `data-tr/data-en` (unchanged); AR/RU exist inside the panel only.

## Known, not touched (owner scope)
- The heading "Siz onaylayin, BED4BOOK isi yapsin." still exists as the title of the separate workflow section lower on the page (the owner's order named the hero sentence). Hero text still says "ucus" (flights), which is not in the V1 spec; the owner asked only for the removal above. Both are one-line changes if the owner wants them.
- Dev servers serve `header-unified.svg` (the production image does not ship it), which makes the page 1425 px wide under phone emulation; `browser-qa.cjs` is green on the production file set (5 viewports) for base and for this change.
- The server does not store the role field yet (`details.partnerRole` is sent, ignored today).

## Owner fix order 28 Nov 18:15 (round 3)
1. **"Global" removed completely:** the section `#detail-global` ("Global İş Ortaklıkları"), its card in Çözümler (now 5 cards), the link in the Çözümler dropdown, the "How it works" card that linked to it (now links to Çözümler), the route id, and all TR / EN strings. No sitemap exists in base. Test: no `detail-global` / "Global İş Ortakl" / "Global bağlant" in the source or on the page.
2. **No flight claim (flights are not V1), whole page:** hero (TR / EN), About text and its "Ürün desteği" card, the roadmap phase text, the "Flight + hotel" workflow example (button, steps, result), and the "Uçuş satışı" release milestone. Test: no "uçuş" / "flight" anywhere in the page source. **Note for the lead:** removing that milestone changes the release progress figure shown under "Yol Haritası" (the denominator is one smaller); that is arithmetic from the data, not an edit of a figure.
3. **İletişim:** only `founder@bed4book.com` (test: exactly that one e-mail, no phone-like number); nothing invented.
**Header:** unchanged except the one removed dropdown link; the test now pins the sha256 of the base header minus that link (**CHANGED on purpose**, marked in the code).
Screenshots `after-*` retaken. Suite: 14 hero tests pass (90 s timeout under heavy host load), whole corporate suite passes; the panel tests need the longer timeout when the host load is above 30.
