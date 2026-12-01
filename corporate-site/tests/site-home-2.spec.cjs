const { chooseLanguage } = require('./choose-language.cjs');
// SITE-HOME-2 (#1560, owner 29 Nov, S1.30 §5 items 6-9): S1-365 no unverifiable numbers and no ®, the original logo only; S1-366 contact section + footer
// show phone, e-mail and site as links in TR / EN / AR (rtl) / RU (and they are not in the app); S1-367 the video area says "coming soon", no broken player.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test('S1-365 / S1-366 / S1-367 home page', async ({ page }) => {
  test.setTimeout(120000); // four languages on the heavy globe page
  await page.goto('/'); await page.waitForTimeout(600);
  for (const lang of ['tr', 'en', 'ar', 'ru']) { // CHANGED on purpose (lead REJECTED #1566 @36db2ff6): S1-366 needs all four languages
    await chooseLanguage(page, lang); await page.waitForTimeout(200);
    const text = await page.locator('body').innerText();
    expect(text, 'no ®').not.toContain('®');
    // S1-365: no counts of contracts / DMCs / hotels / countries (a number followed by one of those words)
    expect(text).not.toMatch(/\b\d[\d.,]*\s*\+?\s*(otel|hotels?|DMC|ülke|countr(y|ies)|kontrat|contracts?|sözleşme)\b/i);
    const strip = page.locator('#features li');
    await expect(strip).toHaveCount(6);
    expect(await strip.evaluateAll((li) => li.some((x) => /\d/.test(x.textContent.replace(/7\/24|24\/7/, ''))))).toBe(false);
    // S1-367: coming soon, no player, no play button
    const video = page.getByTestId('site-video');
    await expect(video).toBeVisible();
    await expect(video).toContainText({ tr: 'Yakında', en: 'Coming soon', ar: 'قريبًا', ru: 'Скоро' }[lang]);
    expect(await page.evaluate(() => document.documentElement.dir || 'ltr')).toBe(lang === 'ar' ? 'rtl' : 'ltr');
    expect(await page.locator('#video video, #video iframe, #video button').count()).toBe(0);
    // S1-366: contact section and footer, clickable
    const contact = page.getByTestId('site-contact');
    await expect(contact).toContainText('Isa Köşker'); await expect(contact).toContainText({ tr: 'Kurucu', en: 'Founder', ar: 'المؤسس', ru: 'Основатель' }[lang]);
    await expect(contact.locator('a[href="tel:+905327253107"]')).toHaveCount(1);
    await expect(contact.locator('a[href^="mailto:founder@bed4book.com"]')).toHaveCount(1);
    await expect(contact.locator('a[href="https://www.bed4book.com"]')).toHaveCount(1);
    await expect(page.locator('footer a[href="tel:+905327253107"]')).toHaveCount(1);
    await expect(page.locator('footer a[href^="mailto:founder@bed4book.com"]')).toHaveCount(1);
  }
  // schema.org Organization carries the same details
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').first().textContent());
  expect(ld['@type']).toBe('Organization'); expect(ld.email).toBe('founder@bed4book.com'); expect(ld.telephone).toBe('+90 532 725 31 07'); expect(ld.founder.name).toBe('Isa Köşker');
  // S1-365: the logo is the original file
  expect(await page.locator('header img').first().getAttribute('src')).toBe('./bed4book-logo.png');
});
test('S1-365 no ® on the solutions page either; S1-366 the contact details are not in the app', async ({ page }) => {
  await page.goto('/ai-first-solutions.html'); await page.waitForTimeout(400);
  expect(await page.locator('body').innerText()).not.toContain('®');
  const web = path.join(__dirname, '..', '..', 'web');
  if (fs.existsSync(web)) for (const f of fs.readdirSync(web).filter((x) => /\.(js|html)$/.test(x))) {
    const src = fs.readFileSync(path.join(web, f), 'utf8');
    expect(src, f).not.toMatch(/532 725 31 07|\+905327253107/);
  }
});
