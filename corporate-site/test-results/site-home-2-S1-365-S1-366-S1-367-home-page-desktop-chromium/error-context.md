# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: site-home-2.spec.cjs >> S1-365 / S1-366 / S1-367 home page
- Location: tests/site-home-2.spec.cjs:7:1

# Error details

```
Test timeout of 120000ms exceeded.
```

```
Error: locator.selectOption: Test timeout of 120000ms exceeded.
Call log:
  - waiting for getByTestId('site-lang')
    - locator resolved to <select id="siteLang" data-testid="site-lang" aria-label="Dil / Language">…</select>
  - attempting select option action
    - waiting for element to be visible and enabled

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
        - link "Home" [ref=e7] [cursor=pointer]:
          - /url: "#marketplace"
        - link "About" [ref=e8] [cursor=pointer]:
          - /url: "#about"
        - group [ref=e9]:
          - generic "Solutions ⌄" [ref=e10] [cursor=pointer]
        - link "Roadmap" [ref=e11] [cursor=pointer]:
          - /url: "#roadmap"
        - link "Contact" [ref=e12] [cursor=pointer]:
          - /url: "#contact"
        - generic [ref=e13]:
          - generic [ref=e14]: Dil / Language
          - combobox "Dil / Language" [ref=e15] [cursor=pointer]:
            - option "TR"
            - option "EN" [selected]
            - option "AR"
            - option "RU"
        - link "B2B Login" [ref=e16] [cursor=pointer]:
          - /url: https://agent.bed4book.com/app/
  - main [ref=e17]:
    - generic [ref=e19]:
      - generic [ref=e20]: GLOBAL TRAVEL MARKETPLACE
      - generic [ref=e22]:
        - generic [ref=e23]:
          - heading "Product, technology and sales support in one platform." [level=1] [ref=e24]
          - paragraph [ref=e25]: Manage hotels, transfers and tours in one place.
          - generic [ref=e26]:
            - link "B2B Login" [ref=e27] [cursor=pointer]:
              - /url: https://agent.bed4book.com/app/
            - link "Explore Platform" [ref=e28] [cursor=pointer]:
              - /url: "#v2-solutions"
          - link "Pilot target · December 2026" [ref=e29] [cursor=pointer]:
            - /url: "#roadmap"
        - generic [ref=e30]:
          - img "Türkiye’den dünyaya temsili bağlantıları gösteren etkileşimli üç boyutlu küre" [ref=e32]
          - generic [ref=e34]:
            - button "Pause rotation" [ref=e35] [cursor=pointer]
            - link "NASA Blue Marble" [ref=e36] [cursor=pointer]:
              - /url: https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/
        - region "Become a Partner" [ref=e38]:
          - heading "Become a Partner" [level=2] [ref=e40]
          - paragraph [ref=e41]: Reach us in three short steps and our team will get back to you.
          - form "Become a Partner" [ref=e42]:
            - group "1 · Who are you?" [ref=e43]:
              - generic [ref=e45]:
                - generic [ref=e46]:
                  - radio "DMC" [ref=e47] [cursor=pointer]
                  - generic [ref=e48]: DMC
                - generic [ref=e49]:
                  - radio "Agency" [ref=e50] [cursor=pointer]
                  - generic [ref=e51]: Agency
                - generic [ref=e52]:
                  - radio "Hotel" [ref=e53] [cursor=pointer]
                  - generic [ref=e54]: Hotel
                - generic [ref=e55]:
                  - radio "Technology partner" [ref=e56] [cursor=pointer]
                  - generic [ref=e57]: Technology partner
            - group "2 · What do you need?" [ref=e58]:
              - generic [ref=e60]:
                - generic [ref=e61]:
                  - checkbox "Hotel booking" [ref=e62] [cursor=pointer]
                  - generic [ref=e63]: Hotel booking
                - generic [ref=e64]:
                  - checkbox "Technology and integration" [ref=e65] [cursor=pointer]
                  - generic [ref=e66]: Technology and integration
            - group "3 · Your contact details" [ref=e67]:
              - generic [ref=e69]:
                - generic [ref=e70]:
                  - generic [ref=e71]: Company name
                  - textbox "Company name" [ref=e72]
                - generic [ref=e73]:
                  - generic [ref=e74]: Contact person
                  - textbox "Contact person" [ref=e75]
                - generic [ref=e76]:
                  - generic [ref=e77]: E-mail
                  - textbox "E-mail" [ref=e78]
                - generic [ref=e79]:
                  - generic [ref=e80]: Phone
                  - textbox "Phone" [ref=e81]
              - paragraph [ref=e82]: An e-mail or a phone number is enough.
            - alert [ref=e83]
            - button "Send" [ref=e84]
    - region "Özellikler / Features" [ref=e85]:
      - list [ref=e87]:
        - listitem [ref=e88]: Central Marketplace
        - listitem [ref=e89]: Smart Distribution
        - listitem [ref=e90]: Contract & Price Management
        - listitem [ref=e91]: API & Integration
        - listitem [ref=e92]: AI & Automation (approval flows)
        - listitem [ref=e93]: 24/7 Operations
    - generic [ref=e95]:
      - heading "Product video" [level=2] [ref=e96]
      - img "Video yakında / Video coming soon" [ref=e97]:
        - generic [ref=e98]: Coming soon
    - generic [ref=e101]:
      - generic [ref=e102]:
        - generic [ref=e103]: BED4BOOK / ECOSYSTEM
        - heading "Solutions for travel operations and sales" [level=2] [ref=e104]
        - paragraph [ref=e105]: The platform operator controls distribution rules. DMCs can participate as suppliers and buyers, with commercial identities protected.
      - generic [ref=e106]:
        - link "01 / MARKETPLACE Central Marketplace Open your hotel, transfer and tour products to authorised DMCs and sub-agencies while protecting commercial identities and contract terms. Explore details →" [ref=e107] [cursor=pointer]:
          - /url: "#detail-marketplace"
          - generic [aria-hidden] [ref=e108]: ◉
          - generic [ref=e109]: 01 / MARKETPLACE
          - heading "Central Marketplace" [level=3] [ref=e110]
          - paragraph [ref=e111]: Open your hotel, transfer and tour products to authorised DMCs and sub-agencies while protecting commercial identities and contract terms.
          - generic [ref=e112]: Explore details →
        - link "02 / DISTRIBUTION Intelligent Distribution Distribute allotments, rates and stop-sales by room, date and market. Explore details →" [ref=e113] [cursor=pointer]:
          - /url: "#detail-distribution"
          - generic [aria-hidden] [ref=e114]: ⌁
          - generic [ref=e115]: 02 / DISTRIBUTION
          - heading "Intelligent Distribution" [level=3] [ref=e116]
          - paragraph [ref=e117]: Distribute allotments, rates and stop-sales by room, date and market.
          - generic [ref=e118]: Explore details →
        - link "03 / CONTRACTS Contracts & Pricing Keep contract terms in one place and check which rooms, dates and markets a hotel offer applies to. Ledger, commission and collection tracking sit in the same place. Explore details →" [ref=e119] [cursor=pointer]:
          - /url: "#detail-contracts"
          - generic [aria-hidden] [ref=e120]: ▤
          - generic [ref=e121]: 03 / CONTRACTS
          - heading "Contracts & Pricing" [level=3] [ref=e122]
          - paragraph [ref=e123]: Keep contract terms in one place and check which rooms, dates and markets a hotel offer applies to. Ledger, commission and collection tracking sit in the same place.
          - generic [ref=e124]: Explore details →
        - link "04 / TECHNOLOGY API & Connectivity Load product, rate and availability data into the system. Connections to external systems open as integrations become ready. Explore details →" [ref=e125] [cursor=pointer]:
          - /url: "#detail-technology"
          - generic [aria-hidden] [ref=e126]: ⌘
          - generic [ref=e127]: 04 / TECHNOLOGY
          - heading "API & Connectivity" [level=3] [ref=e128]
          - paragraph [ref=e129]: Load product, rate and availability data into the system. Connections to external systems open as integrations become ready.
          - generic [ref=e130]: Explore details →
        - link "05 / AI AI & Automation Describe the request in plain language. The agent prepares a suggestion, asks for missing information and the action goes through the approval queue. Explore details →" [ref=e131] [cursor=pointer]:
          - /url: "#detail-ai"
          - generic [aria-hidden] [ref=e132]: ✧
          - generic [ref=e133]: 05 / AI
          - heading "AI & Automation" [level=3] [ref=e134]
          - paragraph [ref=e135]: Describe the request in plain language. The agent prepares a suggestion, asks for missing information and the action goes through the approval queue.
          - generic [ref=e136]: Explore details →
      - paragraph [ref=e137]: "Note: Some platform capabilities remain under development or planning."
    - generic [ref=e139]:
      - heading "An example flow for routine work" [level=2] [ref=e140]
      - paragraph [ref=e141]: Our goal is to use agents and automation to handle routine work that takes several staff members. The pilot will measure progress toward at least an 80% reduction in staff time spent on repetitive operations.
      - generic [ref=e142]:
        - heading "Sample workflow" [level=3] [ref=e143]
        - group "İş akışı örnekleri" [ref=e144]:
          - button "Hotel offer" [pressed] [ref=e145] [cursor=pointer]
          - button "Stop-sale" [ref=e146] [cursor=pointer]
        - list [ref=e147]:
          - listitem [ref=e148]: The agent reads the hotel offer and identifies the property, room, dates, discount and sales terms.
          - listitem [ref=e149]: The agent shows affected rates and markets and asks about missing terms.
          - listitem [ref=e150]: With approval, the offer is published and the action is recorded.
        - button "Show approval outcome" [ref=e151]
        - status [ref=e152]
    - generic [ref=e154]:
      - heading "Roadmap" [level=2] [ref=e155]
      - paragraph [ref=e156]: Dates below are planning targets. Progress is updated with verified deliveries.
      - generic [ref=e157]:
        - article [ref=e158]:
          - heading "Software progress for the first commercial release" [level=3] [ref=e159]
          - strong [ref=e160]: 53%
          - progressbar "Yazılım ilerlemesi" [ref=e161]
          - paragraph [ref=e162]: 10/19 planned milestones verified. Each has equal weight.
          - time [ref=e163]: "Last updated: 17 November 2026"
          - group [ref=e164]:
            - generic "See release milestones" [ref=e165] [cursor=pointer]
        - article [ref=e166]:
          - heading "Controlled hotel pilot" [level=3] [ref=e167]
          - strong [ref=e168]: 3/7 pilot steps
          - paragraph [ref=e169]: The target window begins in 16 days.
          - group [ref=e170]:
            - generic "See pilot steps" [ref=e171] [cursor=pointer]
      - generic [ref=e172]:
        - article [ref=e173]:
          - heading "December 2026 · Hotel pilot" [level=3] [ref=e174]
          - paragraph [ref=e175]: Verify product loading, prices, allotment, sales and bookings with selected partners.
        - article [ref=e176]:
          - heading "January 2027 · First commercial launch" [level=3] [ref=e177]
          - paragraph [ref=e178]: Gradual rollout after pilot, finance and production-readiness checks.
        - article [ref=e179]:
          - heading "February–March 2027 · Agents and multi-product sales" [level=3] [ref=e180]
          - paragraph [ref=e181]: Start with offer, stop-sale and price approvals. Add transfer and tour flows as integrations become ready.
    - generic [ref=e183]:
      - heading "Contact" [level=2] [ref=e184]
      - paragraph [ref=e185]: Contact BED4BOOK about the pilot, product supply, technology integrations or commercial partnerships.
      - generic [ref=e186]:
        - strong [ref=e187]: Isa Köşker
        - text: — Founder
        - link "+90 532 725 31 07" [ref=e188] [cursor=pointer]:
          - /url: tel:+905327253107
        - text: ·
        - link "founder@bed4book.com" [ref=e189] [cursor=pointer]:
          - /url: mailto:founder@bed4book.com?subject=BED4BOOK%20Partnership
        - text: ·
        - link "www.bed4book.com" [ref=e190] [cursor=pointer]:
          - /url: https://www.bed4book.com
    - generic [ref=e192]:
      - heading "About BED4BOOK" [level=2] [ref=e193]
      - paragraph [ref=e194]: BED4BOOK brings product, technology and sales support together for travel companies. Manage hotels, transfers and tours in one place and open sales to authorised partners.
      - generic [ref=e195]:
        - article [ref=e196]:
          - heading "Product support" [level=3] [ref=e197]
          - paragraph [ref=e198]: Bring room types, transfer routes and tour capacity into one place. Keep contract terms, travel dates and sales rules with the product.
        - article [ref=e199]:
          - heading "Technology support" [level=3] [ref=e200]
          - paragraph [ref=e201]: Write requests in your own words. An agent prepares the change and asks about missing terms. The system applies the approved action without requiring you to prepare spreadsheets or PDFs for daily requests.
        - article [ref=e202]:
          - heading "Sales support" [level=3] [ref=e203]
          - paragraph [ref=e204]: Control prices, markets and stock together. Publish opportunities sooner and give your team more time for sales.
  - contentinfo [ref=e205]:
    - generic [ref=e206]:
      - generic [ref=e207]: © 2026 BED4BOOK · Global Travel Marketplace & Technology
      - generic [ref=e208]:
        - text: Isa Köşker ·
        - link "+90 532 725 31 07" [ref=e209] [cursor=pointer]:
          - /url: tel:+905327253107
        - text: ·
        - link "founder@bed4book.com" [ref=e210] [cursor=pointer]:
          - /url: mailto:founder@bed4book.com
        - text: ·
        - link "www.bed4book.com" [ref=e211] [cursor=pointer]:
          - /url: https://www.bed4book.com
      - generic [ref=e212]: TRAVEL TECHNOLOGY | HOTEL MARKETPLACE | GLOBAL DISTRIBUTION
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
> 11 |     await page.getByTestId('site-lang').selectOption(lang); await page.waitForTimeout(200);
     |                                         ^ Error: locator.selectOption: Test timeout of 120000ms exceeded.
  12 |     const text = await page.locator('body').innerText();
  13 |     expect(text, 'no ®').not.toContain('®');
  14 |     // S1-365: no counts of contracts / DMCs / hotels / countries (a number followed by one of those words)
  15 |     expect(text).not.toMatch(/\b\d[\d.,]*\s*\+?\s*(otel|hotels?|DMC|ülke|countr(y|ies)|kontrat|contracts?|sözleşme)\b/i);
  16 |     const strip = page.locator('#features li');
  17 |     await expect(strip).toHaveCount(6);
  18 |     expect(await strip.evaluateAll((li) => li.some((x) => /\d/.test(x.textContent.replace(/7\/24|24\/7/, ''))))).toBe(false);
  19 |     // S1-367: coming soon, no player, no play button
  20 |     const video = page.getByTestId('site-video');
  21 |     await expect(video).toBeVisible();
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