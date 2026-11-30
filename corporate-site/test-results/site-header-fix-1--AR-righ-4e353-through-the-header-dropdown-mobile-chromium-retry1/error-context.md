# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: site-header-fix-1.spec.cjs >> /: AR (right to left) and RU through the header dropdown
- Location: tests/site-header-fix-1.spec.cjs:25:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.selectOption: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByTestId('site-lang')
    - locator resolved to <select id="siteLang" data-testid="site-lang" aria-label="Dil / Language">…</select>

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
          - generic "Меню" [ref=e8] [cursor=pointer]:
            - generic [aria-hidden] [ref=e9]: ☰
        - generic [ref=e11]:
          - generic [ref=e12]: Dil / Language
          - combobox "Dil / Language" [ref=e13] [cursor=pointer]:
            - option "TR"
            - option "EN"
            - option "AR"
            - option "RU" [selected]
        - link "Вход B2B" [ref=e14] [cursor=pointer]:
          - /url: https://agent.bed4book.com/app/
  - main [ref=e15]:
    - generic [ref=e17]:
      - generic [ref=e18]: ГЛОБАЛЬНЫЙ ТУРИСТИЧЕСКИЙ МАРКЕТПЛЕЙС
      - generic [ref=e20]:
        - generic [ref=e21]:
          - heading "Продукт, технологии и поддержка продаж на одной платформе." [level=1] [ref=e22]
          - paragraph [ref=e23]: Управляйте отелями, трансферами и турами в одном месте.
          - generic [ref=e24]:
            - link "Вход B2B" [ref=e25] [cursor=pointer]:
              - /url: https://agent.bed4book.com/app/
            - link "Обзор платформы" [ref=e26] [cursor=pointer]:
              - /url: "#v2-solutions"
          - link "Цель пилота · декабрь 2026" [ref=e27] [cursor=pointer]:
            - /url: "#roadmap"
        - generic [ref=e28]:
          - img "Türkiye’den dünyaya temsili bağlantıları gösteren etkileşimli üç boyutlu küre" [ref=e30]
          - generic [ref=e32]:
            - button "Остановить вращение" [ref=e33] [cursor=pointer]
            - link "NASA Blue Marble" [ref=e34] [cursor=pointer]:
              - /url: https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/
        - region "Станьте нашим партнёром" [ref=e36]:
          - heading "Станьте нашим партнёром" [level=2] [ref=e38]
          - paragraph [ref=e39]: Свяжитесь с нами за три коротких шага, и команда вам ответит.
          - form "Станьте нашим партнёром" [ref=e40]:
            - group "1 · Кто вы?" [ref=e41]:
              - generic [ref=e43]:
                - generic [ref=e44]:
                  - radio "DMC" [ref=e45] [cursor=pointer]
                  - generic [ref=e46]: DMC
                - generic [ref=e47]:
                  - radio "Агентство" [ref=e48] [cursor=pointer]
                  - generic [ref=e49]: Агентство
                - generic [ref=e50]:
                  - radio "Отель" [ref=e51] [cursor=pointer]
                  - generic [ref=e52]: Отель
                - generic [ref=e53]:
                  - radio "Технологический партнёр" [ref=e54] [cursor=pointer]
                  - generic [ref=e55]: Технологический партнёр
            - group "2 · Что вам нужно?" [ref=e56]:
              - generic [ref=e58]:
                - generic [ref=e59]:
                  - checkbox "Бронирование отелей" [ref=e60] [cursor=pointer]
                  - generic [ref=e61]: Бронирование отелей
                - generic [ref=e62]:
                  - checkbox "Технологии и интеграция" [ref=e63] [cursor=pointer]
                  - generic [ref=e64]: Технологии и интеграция
            - group "3 · Ваши контакты" [ref=e65]:
              - generic [ref=e67]:
                - generic [ref=e68]:
                  - generic [ref=e69]: Название компании
                  - textbox "Название компании" [ref=e70]
                - generic [ref=e71]:
                  - generic [ref=e72]: Контактное лицо
                  - textbox "Контактное лицо" [ref=e73]
                - generic [ref=e74]:
                  - generic [ref=e75]: Эл. почта
                  - textbox "Эл. почта" [ref=e76]
                - generic [ref=e77]:
                  - generic [ref=e78]: Телефон
                  - textbox "Телефон" [ref=e79]
              - paragraph [ref=e80]: Достаточно эл. почты или телефона.
            - alert [ref=e81]
            - button "Отправить" [ref=e82]
    - region "Özellikler / Features" [ref=e83]:
      - list [ref=e85]:
        - listitem [ref=e86]: Центральный маркетплейс
        - listitem [ref=e87]: Умная дистрибуция
        - listitem [ref=e88]: Управление контрактами и ценами
        - listitem [ref=e89]: API и интеграция
        - listitem [ref=e90]: ИИ и автоматизация (с подтверждением)
        - listitem [ref=e91]: Операции 24/7
    - generic [ref=e93]:
      - heading "Видео о продукте" [level=2] [ref=e94]
      - img "Video yakında / Video coming soon" [ref=e95]:
        - generic [ref=e96]: Скоро
    - generic [ref=e99]:
      - generic [ref=e100]:
        - generic [ref=e101]: BED4BOOK / ECOSYSTEM
        - heading "Solutions for travel operations and sales" [level=2] [ref=e102]
        - paragraph [ref=e103]: The platform operator controls distribution rules. DMCs can participate as suppliers and buyers, with commercial identities protected.
      - generic [ref=e104]:
        - link "01 / MARKETPLACE Центральный маркетплейс Open your hotel, transfer and tour products to authorised DMCs and sub-agencies while protecting commercial identities and contract terms. Explore details →" [ref=e105] [cursor=pointer]:
          - /url: "#detail-marketplace"
          - generic [aria-hidden] [ref=e106]: ◉
          - generic [ref=e107]: 01 / MARKETPLACE
          - heading "Центральный маркетплейс" [level=3] [ref=e108]
          - paragraph [ref=e109]: Open your hotel, transfer and tour products to authorised DMCs and sub-agencies while protecting commercial identities and contract terms.
          - generic [ref=e110]: Explore details →
        - link "02 / DISTRIBUTION Умная дистрибуция Distribute allotments, rates and stop-sales by room, date and market. Explore details →" [ref=e111] [cursor=pointer]:
          - /url: "#detail-distribution"
          - generic [aria-hidden] [ref=e112]: ⌁
          - generic [ref=e113]: 02 / DISTRIBUTION
          - heading "Умная дистрибуция" [level=3] [ref=e114]
          - paragraph [ref=e115]: Distribute allotments, rates and stop-sales by room, date and market.
          - generic [ref=e116]: Explore details →
        - link "03 / CONTRACTS Контракты и цены Keep contract terms in one place and check which rooms, dates and markets a hotel offer applies to. Ledger, commission and collection tracking sit in the same place. Explore details →" [ref=e117] [cursor=pointer]:
          - /url: "#detail-contracts"
          - generic [aria-hidden] [ref=e118]: ▤
          - generic [ref=e119]: 03 / CONTRACTS
          - heading "Контракты и цены" [level=3] [ref=e120]
          - paragraph [ref=e121]: Keep contract terms in one place and check which rooms, dates and markets a hotel offer applies to. Ledger, commission and collection tracking sit in the same place.
          - generic [ref=e122]: Explore details →
        - link "04 / TECHNOLOGY API и подключение Load product, rate and availability data into the system. Connections to external systems open as integrations become ready. Explore details →" [ref=e123] [cursor=pointer]:
          - /url: "#detail-technology"
          - generic [aria-hidden] [ref=e124]: ⌘
          - generic [ref=e125]: 04 / TECHNOLOGY
          - heading "API и подключение" [level=3] [ref=e126]
          - paragraph [ref=e127]: Load product, rate and availability data into the system. Connections to external systems open as integrations become ready.
          - generic [ref=e128]: Explore details →
        - link "05 / AI ИИ и автоматизация Describe the request in plain language. The agent prepares a suggestion, asks for missing information and the action goes through the approval queue. Explore details →" [ref=e129] [cursor=pointer]:
          - /url: "#detail-ai"
          - generic [aria-hidden] [ref=e130]: ✧
          - generic [ref=e131]: 05 / AI
          - heading "ИИ и автоматизация" [level=3] [ref=e132]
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
      - heading "Дорожная карта" [level=2] [ref=e153]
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
      - heading "Контакты" [level=2] [ref=e182]
      - paragraph [ref=e183]: Свяжитесь с BED4BOOK по вопросам пилота, поставки продуктов, технологической интеграции или коммерческого партнёрства.
      - generic [ref=e184]:
        - strong [ref=e185]: Isa Köşker
        - text: — Основатель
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
  1  | // SITE-HEADER-FIX-1 (#1546, S1.30 §4.1-4.2, S1-322 / S1-348): every corporate-site page has ONE logo in the header and ONE language control, a dropdown in
  2  | // the header with the four languages (TR, EN, AR, RU), the same control and order as the app top bar.
  3  | const { test, expect } = require('@playwright/test');
  4  | for (const path of ['/', '/ai-first-solutions.html']) {
  5  |   test(`${path}: one logo and one language dropdown in the header`, async ({ page }) => {
  6  |     await page.goto(path); await page.waitForTimeout(600);
  7  |     const header = page.locator('header').first();
  8  |     // the header artwork paints the logo; the <img> is kept for the link but never painted as a second copy
  9  |     const painted = await header.locator('img').evaluateAll((imgs) => imgs.filter((i) => { const s = getComputedStyle(i); const r = i.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0; }).length);
  10 |     expect(painted, 'no second logo on top of the header artwork').toBe(0);
  11 |     const select = page.getByTestId('site-lang');
  12 |     await expect(select).toHaveCount(1);
  13 |     expect(await select.evaluate((el) => el.tagName)).toBe('SELECT');
  14 |     expect(await select.evaluate((el) => !!el.closest('header'))).toBe(true);
  15 |     expect(await select.locator('option').evaluateAll((o) => o.map((x) => x.value))).toEqual(['tr', 'en', 'ar', 'ru']); // app order, the four languages (S1-242 + S1-348; lead REJECTED review of #1551)
  16 |     expect(await page.locator('[data-lang], .v2-langs, .pt-lang, [data-testid^="partner-lang-"]').count(), 'no other language control').toBe(0);
  17 |     const before = await page.locator('html').getAttribute('lang');
  18 |     await select.selectOption(before === 'en' ? 'tr' : 'en');
  19 |     await expect(page.locator('html')).toHaveAttribute('lang', before === 'en' ? 'tr' : 'en');
  20 |     expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll').toBe(true);
  21 |   });
  22 | }
  23 | // S1-242 (lead REJECTED review of #1551): both pages speak TR / EN / AR / RU through the dropdown; AR turns the page right to left without sideways scroll
  24 | for (const [pagePath, sample] of [['/', { ar: 'اتصل بنا', ru: 'Контакты' }], ['/ai-first-solutions.html', { ar: 'اتصل بنا', ru: 'Контакты' }]]) {
  25 |   test(`${pagePath}: AR (right to left) and RU through the header dropdown`, async ({ page }) => {
  26 |     await page.goto(pagePath); await page.waitForTimeout(600);
  27 |     for (const code of ['ar', 'ru', 'tr']) {
> 28 |       await page.getByTestId('site-lang').selectOption(code); await page.waitForTimeout(200);
     |                                           ^ Error: locator.selectOption: Test timeout of 30000ms exceeded.
  29 |       expect(await page.evaluate(() => document.documentElement.lang)).toBe(code);
  30 |       expect(await page.evaluate(() => document.documentElement.dir || 'ltr')).toBe(code === 'ar' ? 'rtl' : 'ltr');
  31 |       if (sample[code]) await expect(page.locator('header')).toContainText(sample[code]);
  32 |       expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  33 |     }
  34 |   });
  35 | }
  36 | 
```