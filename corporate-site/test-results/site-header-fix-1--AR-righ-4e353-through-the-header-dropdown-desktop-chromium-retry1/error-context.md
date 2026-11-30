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
        - link "Главная" [ref=e7] [cursor=pointer]:
          - /url: "#marketplace"
        - link "О нас" [ref=e8] [cursor=pointer]:
          - /url: "#about"
        - group [ref=e9]:
          - generic "Решения ⌄" [ref=e10] [cursor=pointer]
        - link "Дорожная карта" [ref=e11] [cursor=pointer]:
          - /url: "#roadmap"
        - link "Контакты" [ref=e12] [cursor=pointer]:
          - /url: "#contact"
        - generic [ref=e13]:
          - generic [ref=e14]: Dil / Language
          - combobox "Dil / Language" [ref=e15] [cursor=pointer]:
            - option "TR"
            - option "EN"
            - option "AR"
            - option "RU" [selected]
        - link "Вход B2B" [ref=e16] [cursor=pointer]:
          - /url: https://agent.bed4book.com/app/
  - main [ref=e17]:
    - generic [ref=e19]:
      - generic [ref=e20]: ГЛОБАЛЬНЫЙ ТУРИСТИЧЕСКИЙ МАРКЕТПЛЕЙС
      - generic [ref=e22]:
        - generic [ref=e23]:
          - heading "Продукт, технологии и поддержка продаж на одной платформе." [level=1] [ref=e24]
          - paragraph [ref=e25]: Управляйте отелями, трансферами и турами в одном месте.
          - generic [ref=e26]:
            - link "Вход B2B" [ref=e27] [cursor=pointer]:
              - /url: https://agent.bed4book.com/app/
            - link "Обзор платформы" [ref=e28] [cursor=pointer]:
              - /url: "#v2-solutions"
          - link "Цель пилота · декабрь 2026" [ref=e29] [cursor=pointer]:
            - /url: "#roadmap"
        - generic [ref=e30]:
          - img "Türkiye’den dünyaya temsili bağlantıları gösteren etkileşimli üç boyutlu küre" [ref=e32]
          - generic [ref=e34]:
            - button "Остановить вращение" [ref=e35] [cursor=pointer]
            - link "NASA Blue Marble" [ref=e36] [cursor=pointer]:
              - /url: https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/
        - region "Станьте нашим партнёром" [ref=e38]:
          - heading "Станьте нашим партнёром" [level=2] [ref=e40]
          - paragraph [ref=e41]: Свяжитесь с нами за три коротких шага, и команда вам ответит.
          - form "Станьте нашим партнёром" [ref=e42]:
            - group "1 · Кто вы?" [ref=e43]:
              - generic [ref=e45]:
                - generic [ref=e46]:
                  - radio "DMC" [ref=e47] [cursor=pointer]
                  - generic [ref=e48]: DMC
                - generic [ref=e49]:
                  - radio "Агентство" [ref=e50] [cursor=pointer]
                  - generic [ref=e51]: Агентство
                - generic [ref=e52]:
                  - radio "Отель" [ref=e53] [cursor=pointer]
                  - generic [ref=e54]: Отель
                - generic [ref=e55]:
                  - radio "Технологический партнёр" [ref=e56] [cursor=pointer]
                  - generic [ref=e57]: Технологический партнёр
            - group "2 · Что вам нужно?" [ref=e58]:
              - generic [ref=e60]:
                - generic [ref=e61]:
                  - checkbox "Бронирование отелей" [ref=e62] [cursor=pointer]
                  - generic [ref=e63]: Бронирование отелей
                - generic [ref=e64]:
                  - checkbox "Технологии и интеграция" [ref=e65] [cursor=pointer]
                  - generic [ref=e66]: Технологии и интеграция
            - group "3 · Ваши контакты" [ref=e67]:
              - generic [ref=e69]:
                - generic [ref=e70]:
                  - generic [ref=e71]: Название компании
                  - textbox "Название компании" [ref=e72]
                - generic [ref=e73]:
                  - generic [ref=e74]: Контактное лицо
                  - textbox "Контактное лицо" [ref=e75]
                - generic [ref=e76]:
                  - generic [ref=e77]: Эл. почта
                  - textbox "Эл. почта" [ref=e78]
                - generic [ref=e79]:
                  - generic [ref=e80]: Телефон
                  - textbox "Телефон" [ref=e81]
              - paragraph [ref=e82]: Достаточно эл. почты или телефона.
            - alert [ref=e83]
            - button "Отправить" [ref=e84]
    - region "Özellikler / Features" [ref=e85]:
      - list [ref=e87]:
        - listitem [ref=e88]: Центральный маркетплейс
        - listitem [ref=e89]: Умная дистрибуция
        - listitem [ref=e90]: Управление контрактами и ценами
        - listitem [ref=e91]: API и интеграция
        - listitem [ref=e92]: ИИ и автоматизация (с подтверждением)
        - listitem [ref=e93]: Операции 24/7
    - generic [ref=e95]:
      - heading "Видео о продукте" [level=2] [ref=e96]
      - img "Video yakında / Video coming soon" [ref=e97]:
        - generic [ref=e98]: Скоро
    - generic [ref=e101]:
      - generic [ref=e102]:
        - generic [ref=e103]: BED4BOOK / ECOSYSTEM
        - heading "Solutions for travel operations and sales" [level=2] [ref=e104]
        - paragraph [ref=e105]: The platform operator controls distribution rules. DMCs can participate as suppliers and buyers, with commercial identities protected.
      - generic [ref=e106]:
        - link "01 / MARKETPLACE Центральный маркетплейс Open your hotel, transfer and tour products to authorised DMCs and sub-agencies while protecting commercial identities and contract terms. Explore details →" [ref=e107] [cursor=pointer]:
          - /url: "#detail-marketplace"
          - generic [aria-hidden] [ref=e108]: ◉
          - generic [ref=e109]: 01 / MARKETPLACE
          - heading "Центральный маркетплейс" [level=3] [ref=e110]
          - paragraph [ref=e111]: Open your hotel, transfer and tour products to authorised DMCs and sub-agencies while protecting commercial identities and contract terms.
          - generic [ref=e112]: Explore details →
        - link "02 / DISTRIBUTION Умная дистрибуция Distribute allotments, rates and stop-sales by room, date and market. Explore details →" [ref=e113] [cursor=pointer]:
          - /url: "#detail-distribution"
          - generic [aria-hidden] [ref=e114]: ⌁
          - generic [ref=e115]: 02 / DISTRIBUTION
          - heading "Умная дистрибуция" [level=3] [ref=e116]
          - paragraph [ref=e117]: Distribute allotments, rates and stop-sales by room, date and market.
          - generic [ref=e118]: Explore details →
        - link "03 / CONTRACTS Контракты и цены Keep contract terms in one place and check which rooms, dates and markets a hotel offer applies to. Ledger, commission and collection tracking sit in the same place. Explore details →" [ref=e119] [cursor=pointer]:
          - /url: "#detail-contracts"
          - generic [aria-hidden] [ref=e120]: ▤
          - generic [ref=e121]: 03 / CONTRACTS
          - heading "Контракты и цены" [level=3] [ref=e122]
          - paragraph [ref=e123]: Keep contract terms in one place and check which rooms, dates and markets a hotel offer applies to. Ledger, commission and collection tracking sit in the same place.
          - generic [ref=e124]: Explore details →
        - link "04 / TECHNOLOGY API и подключение Load product, rate and availability data into the system. Connections to external systems open as integrations become ready. Explore details →" [ref=e125] [cursor=pointer]:
          - /url: "#detail-technology"
          - generic [aria-hidden] [ref=e126]: ⌘
          - generic [ref=e127]: 04 / TECHNOLOGY
          - heading "API и подключение" [level=3] [ref=e128]
          - paragraph [ref=e129]: Load product, rate and availability data into the system. Connections to external systems open as integrations become ready.
          - generic [ref=e130]: Explore details →
        - link "05 / AI ИИ и автоматизация Describe the request in plain language. The agent prepares a suggestion, asks for missing information and the action goes through the approval queue. Explore details →" [ref=e131] [cursor=pointer]:
          - /url: "#detail-ai"
          - generic [aria-hidden] [ref=e132]: ✧
          - generic [ref=e133]: 05 / AI
          - heading "ИИ и автоматизация" [level=3] [ref=e134]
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
      - heading "Дорожная карта" [level=2] [ref=e155]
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
      - heading "Контакты" [level=2] [ref=e184]
      - paragraph [ref=e185]: Свяжитесь с BED4BOOK по вопросам пилота, поставки продуктов, технологической интеграции или коммерческого партнёрства.
      - generic [ref=e186]:
        - strong [ref=e187]: Isa Köşker
        - text: — Основатель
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