# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: site-home-2.spec.cjs >> S1-365 / S1-366 / S1-367 home page
- Location: tests/site-home-2.spec.cjs:7:1

# Error details

```
Error: Channel closed
```

```
Error: expect(locator).toBeVisible() failed

Locator: getByTestId('site-video')
Expected: visible
Error: Test ended.

Call log:
  - Expect "toBeVisible" getByTestId('site-video') with timeout 10000ms
  - waiting for getByTestId('site-video')
  - Test ended.

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - generic [ref=e3]:
      - link "BED4BOOK ana sayfa" [ref=e4] [cursor=pointer]:
        - /url: "#marketplace"
        - img "bed4book.com — hotel wholesale platform" [ref=e5]
      - navigation "Ana menü" [ref=e6]:
        - group [ref=e7]:
          - generic "Menu" [ref=e8] [cursor=pointer]:
            - generic [aria-hidden] [ref=e9]: ☰
        - generic [ref=e11]:
          - generic [ref=e12]: Dil / Language
          - combobox "Dil / Language" [ref=e13] [cursor=pointer]:
            - option "TR"
            - option "EN" [selected]
            - option "AR"
            - option "RU"
        - link "B2B Login" [ref=e14] [cursor=pointer]:
          - /url: https://agent.bed4book.com/app/
  - main [ref=e15]:
    - generic [ref=e17]:
      - generic [ref=e18]: GLOBAL TRAVEL MARKETPLACE
      - generic [ref=e20]:
        - generic [ref=e21]:
          - heading "Product, technology and sales support in one platform." [level=1] [ref=e22]
          - paragraph [ref=e23]: Manage hotels, transfers and tours in one place.
          - generic [ref=e24]:
            - link "B2B Login" [ref=e25] [cursor=pointer]:
              - /url: https://agent.bed4book.com/app/
            - link "Explore Platform" [ref=e26] [cursor=pointer]:
              - /url: "#v2-solutions"
          - link "Pilot target · December 2026" [ref=e27] [cursor=pointer]:
            - /url: "#roadmap"
        - generic [ref=e28]:
          - img "Türkiye’den dünyaya temsili bağlantıları gösteren etkileşimli üç boyutlu küre" [ref=e30]
          - generic [ref=e32]:
            - button "Pause rotation" [ref=e33] [cursor=pointer]
            - link "NASA Blue Marble" [ref=e34] [cursor=pointer]:
              - /url: https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/
        - region "Become a Partner" [ref=e36]:
          - heading "Become a Partner" [level=2] [ref=e38]
          - paragraph [ref=e39]: Reach us in three short steps and our team will get back to you.
          - form "Become a Partner" [ref=e40]:
            - group "1 · Who are you?" [ref=e41]:
              - generic [ref=e43]:
                - generic [ref=e44]:
                  - radio "DMC" [ref=e45] [cursor=pointer]
                  - generic [ref=e46]: DMC
                - generic [ref=e47]:
                  - radio "Agency" [ref=e48] [cursor=pointer]
                  - generic [ref=e49]: Agency
                - generic [ref=e50]:
                  - radio "Hotel" [ref=e51] [cursor=pointer]
                  - generic [ref=e52]: Hotel
                - generic [ref=e53]:
                  - radio "Technology partner" [ref=e54] [cursor=pointer]
                  - generic [ref=e55]: Technology partner
            - group "2 · What do you need?" [ref=e56]:
              - generic [ref=e58]:
                - generic [ref=e59]:
                  - checkbox "Hotel booking" [ref=e60] [cursor=pointer]
                  - generic [ref=e61]: Hotel booking
                - generic [ref=e62]:
                  - checkbox "Technology and integration" [ref=e63] [cursor=pointer]
                  - generic [ref=e64]: Technology and integration
            - group "3 · Your contact details" [ref=e65]:
              - generic [ref=e67]:
                - generic [ref=e68]:
                  - generic [ref=e69]: Company name
                  - textbox "Company name" [ref=e70]
                - generic [ref=e71]:
                  - generic [ref=e72]: Contact person
                  - textbox "Contact person" [ref=e73]
                - generic [ref=e74]:
                  - generic [ref=e75]: E-mail
                  - textbox "E-mail" [ref=e76]
                - generic [ref=e77]:
                  - generic [ref=e78]: Phone
                  - textbox "Phone" [ref=e79]
              - paragraph [ref=e80]: An e-mail or a phone number is enough.
            - alert [ref=e81]
            - button "Send" [ref=e82]
    - region "Özellikler / Features" [ref=e83]:
      - list [ref=e85]:
        - listitem [ref=e86]: Central Marketplace
        - listitem [ref=e87]: Smart Distribution
        - listitem [ref=e88]: Contract & Price Management
        - listitem [ref=e89]: API & Integration
        - listitem [ref=e90]: AI & Automation (approval flows)
        - listitem [ref=e91]: 24/7 Operations
    - generic [ref=e93]:
      - heading "Product video" [level=2] [ref=e94]
      - img "Video yakında / Video coming soon" [ref=e95]:
        - generic [ref=e96]: Coming soon
    - generic [ref=e99]:
      - generic [ref=e100]:
        - generic [ref=e101]: BED4BOOK / ECOSYSTEM
        - heading "Solutions for travel operations and sales" [level=2] [ref=e102]
        - paragraph [ref=e103]: The platform operator controls distribution rules. DMCs can participate as suppliers and buyers, with commercial identities protected.
      - generic [ref=e104]:
        - link "01 / MARKETPLACE Central Marketplace Open your hotel, transfer and tour products to authorised DMCs and sub-agencies while protecting commercial identities and contract terms. Explore details →" [ref=e105] [cursor=pointer]:
          - /url: "#detail-marketplace"
          - generic [aria-hidden] [ref=e106]: ◉
          - generic [ref=e107]: 01 / MARKETPLACE
          - heading "Central Marketplace" [level=3] [ref=e108]
          - paragraph [ref=e109]: Open your hotel, transfer and tour products to authorised DMCs and sub-agencies while protecting commercial identities and contract terms.
          - generic [ref=e110]: Explore details →
        - link "02 / DISTRIBUTION Intelligent Distribution Distribute allotments, rates and stop-sales by room, date and market. Explore details →" [ref=e111] [cursor=pointer]:
          - /url: "#detail-distribution"
          - generic [aria-hidden] [ref=e112]: ⌁
          - generic [ref=e113]: 02 / DISTRIBUTION
          - heading "Intelligent Distribution" [level=3] [ref=e114]
          - paragraph [ref=e115]: Distribute allotments, rates and stop-sales by room, date and market.
          - generic [ref=e116]: Explore details →
        - link "03 / CONTRACTS Contracts & Pricing Keep contract terms in one place and check which rooms, dates and markets a hotel offer applies to. Ledger, commission and collection tracking sit in the same place. Explore details →" [ref=e117] [cursor=pointer]:
          - /url: "#detail-contracts"
          - generic [aria-hidden] [ref=e118]: ▤
          - generic [ref=e119]: 03 / CONTRACTS
          - heading "Contracts & Pricing" [level=3] [ref=e120]
          - paragraph [ref=e121]: Keep contract terms in one place and check which rooms, dates and markets a hotel offer applies to. Ledger, commission and collection tracking sit in the same place.
          - generic [ref=e122]: Explore details →
        - link "04 / TECHNOLOGY API & Connectivity Load product, rate and availability data into the system. Connections to external systems open as integrations become ready. Explore details →" [ref=e123] [cursor=pointer]:
          - /url: "#detail-technology"
          - generic [aria-hidden] [ref=e124]: ⌘
          - generic [ref=e125]: 04 / TECHNOLOGY
          - heading "API & Connectivity" [level=3] [ref=e126]
          - paragraph [ref=e127]: Load product, rate and availability data into the system. Connections to external systems open as integrations become ready.
          - generic [ref=e128]: Explore details →
        - link "05 / AI AI & Automation Describe the request in plain language. The agent prepares a suggestion, asks for missing information and the action goes through the approval queue. Explore details →" [ref=e129] [cursor=pointer]:
          - /url: "#detail-ai"
          - generic [aria-hidden] [ref=e130]: ✧
          - generic [ref=e131]: 05 / AI
          - heading "AI & Automation" [level=3] [ref=e132]
          - paragraph [ref=e133]: Describe the request in plain language. The agent prepares a suggestion, asks for missing information and the action goes through the approval queue.
          - generic [ref=e134]: Explore details →
      - paragraph [ref=e135]: "Note: Some platform capabilities remain under development or planning."
    - generic [ref=e137]:
      - heading "An example flow for routine work" [level=2] [ref=e138]
      - paragraph [ref=e139]: Our goal is to use agents and automation to handle routine work that takes several staff members. The pilot will measure progress toward at least an 80% reduction in staff time spent on repetitive operations.
      - generic [ref=e140]:
        - heading "Sample workflow" [level=3] [ref=e141]
        - group "İş akışı örnekleri" [ref=e142]:
          - button "Hotel offer" [pressed] [ref=e143] [cursor=pointer]
          - button "Stop-sale" [ref=e144] [cursor=pointer]
        - list [ref=e145]:
          - listitem [ref=e146]: The agent reads the hotel offer and identifies the property, room, dates, discount and sales terms.
          - listitem [ref=e147]: The agent shows affected rates and markets and asks about missing terms.
          - listitem [ref=e148]: With approval, the offer is published and the action is recorded.
        - button "Show approval outcome" [ref=e149]
        - status [ref=e150]
    - generic [ref=e152]:
      - heading "Roadmap" [level=2] [ref=e153]
      - paragraph [ref=e154]: Dates below are planning targets. Progress is updated with verified deliveries.
      - generic [ref=e155]:
        - article [ref=e156]:
          - heading "Software progress for the first commercial release" [level=3] [ref=e157]
          - strong [ref=e158]: 53%
          - progressbar "Yazılım ilerlemesi" [ref=e159]
          - paragraph [ref=e160]: 10/19 planned milestones verified. Each has equal weight.
          - time [ref=e161]: "Last updated: 17 November 2026"
          - group [ref=e162]:
            - generic "See release milestones" [ref=e163] [cursor=pointer]
        - article [ref=e164]:
          - heading "Controlled hotel pilot" [level=3] [ref=e165]
          - strong [ref=e166]: 3/7 pilot steps
          - paragraph [ref=e167]: The target window begins in 16 days.
          - group [ref=e168]:
            - generic "See pilot steps" [ref=e169] [cursor=pointer]
      - generic [ref=e170]:
        - article [ref=e171]:
          - heading "December 2026 · Hotel pilot" [level=3] [ref=e172]
          - paragraph [ref=e173]: Verify product loading, prices, allotment, sales and bookings with selected partners.
        - article [ref=e174]:
          - heading "January 2027 · First commercial launch" [level=3] [ref=e175]
          - paragraph [ref=e176]: Gradual rollout after pilot, finance and production-readiness checks.
        - article [ref=e177]:
          - heading "February–March 2027 · Agents and multi-product sales" [level=3] [ref=e178]
          - paragraph [ref=e179]: Start with offer, stop-sale and price approvals. Add transfer and tour flows as integrations become ready.
    - generic [ref=e181]:
      - heading "Contact" [level=2] [ref=e182]
      - paragraph [ref=e183]: Contact BED4BOOK about the pilot, product supply, technology integrations or commercial partnerships.
      - generic [ref=e184]:
        - strong [ref=e185]: Isa Köşker
        - text: — Founder
        - link "+90 532 725 31 07" [ref=e186] [cursor=pointer]:
          - /url: tel:+905327253107
        - text: ·
        - link "founder@bed4book.com" [ref=e187] [cursor=pointer]:
          - /url: mailto:founder@bed4book.com?subject=BED4BOOK%20Partnership
        - text: ·
        - link "www.bed4book.com" [ref=e188] [cursor=pointer]:
          - /url: https://www.bed4book.com
    - generic [ref=e190]:
      - heading "About BED4BOOK" [level=2] [ref=e191]
      - paragraph [ref=e192]: BED4BOOK brings product, technology and sales support together for travel companies. Manage hotels, transfers and tours in one place and open sales to authorised partners.
      - generic [ref=e193]:
        - article [ref=e194]:
          - heading "Product support" [level=3] [ref=e195]
          - paragraph [ref=e196]: Bring room types, transfer routes and tour capacity into one place. Keep contract terms, travel dates and sales rules with the product.
        - article [ref=e197]:
          - heading "Technology support" [level=3] [ref=e198]
          - paragraph [ref=e199]: Write requests in your own words. An agent prepares the change and asks about missing terms. The system applies the approved action without requiring you to prepare spreadsheets or PDFs for daily requests.
        - article [ref=e200]:
          - heading "Sales support" [level=3] [ref=e201]
          - paragraph [ref=e202]: Control prices, markets and stock together. Publish opportunities sooner and give your team more time for sales.
  - contentinfo [ref=e203]:
    - generic [ref=e204]:
      - generic [ref=e205]: © 2026 BED4BOOK · Global Travel Marketplace & Technology
      - generic [ref=e206]:
        - text: Isa Köşker ·
        - link "+90 532 725 31 07" [ref=e207] [cursor=pointer]:
          - /url: tel:+905327253107
        - text: ·
        - link "founder@bed4book.com" [ref=e208] [cursor=pointer]:
          - /url: mailto:founder@bed4book.com
        - text: ·
        - link "www.bed4book.com" [ref=e209] [cursor=pointer]:
          - /url: https://www.bed4book.com
      - generic [ref=e210]: TRAVEL TECHNOLOGY | HOTEL MARKETPLACE | GLOBAL DISTRIBUTION
```

# Test source

```ts
  1  | // SITE-HOME-2 (#1560, owner 29 Nov, S1.30 §5 items 6-9): S1-365 no unverifiable numbers and no ®, the original logo only; S1-366 contact section + footer
  2  | // show phone, e-mail and site as links in TR / EN / AR (rtl) / RU (and they are not in the app); S1-367 the video area says "coming soon", no broken player.
  3  | const { test, expect } = require('@playwright/test');
  4  | const fs = require('fs');
  5  | const path = require('path');
  6  | 
  7  | test('S1-365 / S1-366 / S1-367 home page', async ({ page }) => {
  8  |   test.setTimeout(120000); // four languages on the heavy globe page
  9  |   await page.goto('/'); await page.waitForTimeout(600);
  10 |   for (const lang of ['tr', 'en', 'ar', 'ru']) { // CHANGED on purpose (lead REJECTED #1566 @36db2ff6): S1-366 needs all four languages
  11 |     await page.getByTestId('site-lang').selectOption(lang); await page.waitForTimeout(200);
  12 |     const text = await page.locator('body').innerText();
  13 |     expect(text, 'no ®').not.toContain('®');
  14 |     // S1-365: no counts of contracts / DMCs / hotels / countries (a number followed by one of those words)
  15 |     expect(text).not.toMatch(/\b\d[\d.,]*\s*\+?\s*(otel|hotels?|DMC|ülke|countr(y|ies)|kontrat|contracts?|sözleşme)\b/i);
  16 |     const strip = page.locator('#features li');
  17 |     await expect(strip).toHaveCount(6);
  18 |     expect(await strip.evaluateAll((li) => li.some((x) => /\d/.test(x.textContent.replace(/7\/24|24\/7/, ''))))).toBe(false);
  19 |     // S1-367: coming soon, no player, no play button
  20 |     const video = page.getByTestId('site-video');
> 21 |     await expect(video).toBeVisible();
     |                         ^ Error: expect(locator).toBeVisible() failed
  22 |     await expect(video).toContainText({ tr: 'Yakında', en: 'Coming soon', ar: 'قريبًا', ru: 'Скоро' }[lang]);
  23 |     expect(await page.evaluate(() => document.documentElement.dir || 'ltr')).toBe(lang === 'ar' ? 'rtl' : 'ltr');
  24 |     expect(await page.locator('#video video, #video iframe, #video button').count()).toBe(0);
  25 |     // S1-366: contact section and footer, clickable
  26 |     const contact = page.getByTestId('site-contact');
  27 |     await expect(contact).toContainText('Isa Köşker'); await expect(contact).toContainText({ tr: 'Kurucu', en: 'Founder', ar: 'المؤسس', ru: 'Основатель' }[lang]);
  28 |     await expect(contact.locator('a[href="tel:+905327253107"]')).toHaveCount(1);
  29 |     await expect(contact.locator('a[href^="mailto:founder@bed4book.com"]')).toHaveCount(1);
  30 |     await expect(contact.locator('a[href="https://www.bed4book.com"]')).toHaveCount(1);
  31 |     await expect(page.locator('footer a[href="tel:+905327253107"]')).toHaveCount(1);
  32 |     await expect(page.locator('footer a[href^="mailto:founder@bed4book.com"]')).toHaveCount(1);
  33 |   }
  34 |   // schema.org Organization carries the same details
  35 |   const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').first().textContent());
  36 |   expect(ld['@type']).toBe('Organization'); expect(ld.email).toBe('founder@bed4book.com'); expect(ld.telephone).toBe('+90 532 725 31 07'); expect(ld.founder.name).toBe('Isa Köşker');
  37 |   // S1-365: the logo is the original file
  38 |   expect(await page.locator('header img').first().getAttribute('src')).toBe('./bed4book-logo.png');
  39 | });
  40 | test('S1-365 no ® on the solutions page either; S1-366 the contact details are not in the app', async ({ page }) => {
  41 |   await page.goto('/ai-first-solutions.html'); await page.waitForTimeout(400);
  42 |   expect(await page.locator('body').innerText()).not.toContain('®');
  43 |   const web = path.join(__dirname, '..', '..', 'web');
  44 |   if (fs.existsSync(web)) for (const f of fs.readdirSync(web).filter((x) => /\.(js|html)$/.test(x))) {
  45 |     const src = fs.readFileSync(path.join(web, f), 'utf8');
  46 |     expect(src, f).not.toMatch(/532 725 31 07|\+905327253107/);
  47 |   }
  48 | });
  49 | 
```