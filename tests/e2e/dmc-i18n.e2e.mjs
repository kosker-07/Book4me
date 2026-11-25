import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const origin = 'http://dmc-i18n.test';
const modules = ['i18n.js', 'dmc-panel.js', 'dmc-contract-sign.js'];
const contractCopy = {
  en: ['DMC contract', 'Sign contract'],
  ar: ['عقد شركة إدارة الوجهات', 'وقّع العقد'],
  ru: ['Договор DMC', 'Подписать договор'],
};
const turkishPanelCopy = /Yeni alt acente|Alt acente ekle|Alt acentelerim|Henüz alt acente yok|Alt acente|alt acente adı|Durum|Kredi limiti|kredi limiti|Kâr oranı|kâr oranı|pasife al|aktifleştir|Tüm otellerimi aç|tüm otellerimi aç|Kaydet|Limitsiz|Değiştirme|Kredi onayı bekleyen rezervasyonlar|Onay bekleyen rezervasyon|Rezervasyon|Otel|Tarih|Tutar|Onayla|Reddet/u;
const turkishContractCopy = /DMC sözleşmesi|Sözleşmeyi imzala|Bu sözleşmeyi okudum ve kabul ediyorum|Ek koşullar|Ödeme koşulları|Başlangıç tarihi|Bitiş tarihi|İmzalanmadı/u;

let browser;
let assets;
before(async () => {
  assets = new Map(await Promise.all(modules.map(async (file) => [
    '/' + file, await readFile(new URL('../../web/' + file, import.meta.url), 'utf8'),
  ])));
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); });

async function visit(language, width, render, check) {
  const page = await browser.newPage({ locale: language, viewport: { width, height: 900 } });
  try {
    await page.route(origin + '/**', async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/') {
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><main></main>' });
      }
      if (assets.has(pathname)) {
        return route.fulfill({ contentType: 'text/javascript', body: assets.get(pathname) });
      }
      return route.abort();
    });
    await page.goto(origin);
    await page.evaluate(render, language);
    await check(page);
  } finally {
    await page.close();
  }
}

for (const [language, [contractTitle, signButton]] of Object.entries(contractCopy)) {
  for (const width of [390, 1440]) {
    test(`DMC panel in ${language} at ${width}px`, async () => {
      await visit(language, width, async (locale) => {
        const { setLanguage } = await import('/i18n.js');
        const { dmcSubagencies, dmcApprovals } = await import('/dmc-panel.js');
        setLanguage(locale);
        const main = document.querySelector('main');
        const fixtures = {
          '/api/dmc/subagencies': [
            { id: 'a1', name: 'Blue Travel', active: true, credit_limit_eur: null },
            { id: 'a2', name: 'Green Travel', active: false, credit_limit_eur: '100' },
          ],
          '/api/dmc/credit-approvals': [{
            id: 'b1', booking_no: 'B4B-1', agency_name: 'Blue Travel', hotel_name: 'Blue Hotel',
            check_in: '2027-01-01', check_out: '2027-01-02', total: '100', currency: 'EUR',
          }],
        };
        const ctx = {
          view: () => main,
          card: (title, body) => {
            const section = document.createElement('section');
            const heading = document.createElement('h2');
            heading.textContent = title;
            section.append(heading, body);
            return section;
          },
          btn: (label, onClick) => {
            const button = document.createElement('button');
            button.textContent = label;
            button.onclick = onClick;
            return button;
          },
          api: async (path) => {
            if (!(path in fixtures)) throw new Error('Unexpected DMC endpoint: ' + path);
            return { items: fixtures[path] };
          },
        };
        await dmcSubagencies(ctx);
        await dmcApprovals(ctx);
        for (const path of Object.keys(fixtures)) fixtures[path] = [];
        await dmcSubagencies(ctx);
        await dmcApprovals(ctx);
      }, async (page) => {
        assert.equal(await page.getByTestId('dmc-sub-table').count(), 1);
        assert.equal(await page.getByTestId('dmc-approvals').count(), 1);
        if (language === 'ar') {
          for (const testId of ['dmc-sub-table', 'dmc-approvals']) {
            const headers = page.getByTestId(testId).locator('th');
            const first = await headers.first().boundingBox();
            const second = await headers.nth(1).boundingBox();
            assert.ok(first && second && first.x > second.x, testId + ' columns should run right to left');
          }
        }
        const panel = page.locator('main');
        const fieldCopy = await panel.locator('input').evaluateAll((inputs) =>
          inputs.flatMap((input) => [input.placeholder, input.getAttribute('aria-label')]).join('\n'));
        assert.doesNotMatch((await panel.innerText()) + '\n' + fieldCopy, turkishPanelCopy);
      });
    });

    test(`DMC contract signing in ${language} at ${width}px`, async () => {
      await visit(language, width, async (locale) => {
        const { setLanguage, supportedLanguages } = await import('/i18n.js');
        const { renderDmcContractSign } = await import('/dmc-contract-sign.js');
        setLanguage(locale);
        const el = (tag, { cls, text, testid, onClick, onChange, ...props } = {}, children = []) => {
          const element = document.createElement(tag);
          if (cls) element.className = cls;
          if (text !== undefined) element.textContent = text;
          if (testid) element.dataset.testid = testid;
          if (onClick) element.onclick = onClick;
          if (onChange) element.onchange = onChange;
          Object.assign(element, props);
          element.append(...children);
          return element;
        };
        await renderDmcContractSign({
          view: document.querySelector('main'), el,
          api: async (path) => {
            if (path !== '/api/dmc/contracts/current') throw new Error('Unexpected contract endpoint: ' + path);
            return {
              contract: {
                version: 1, startsOn: '2027-01-01', endsOn: '2027-12-31',
                services: ['Transfers'], currencies: ['EUR'], paymentTerms: 'Net 30',
                extraTerms: 'Standard terms',
              },
              signatures: { bed4book: { signerUserId: 'operator', signedAt: '2026-11-01T12:00:00Z' } },
              languages: supportedLanguages,
            };
          },
        });
      }, async (page) => {
        const screen = page.getByTestId('dmc-contract-sign');
        assert.equal(await screen.getAttribute('lang'), language);
        assert.equal(await screen.getAttribute('dir'), language === 'ar' ? 'rtl' : 'ltr');
        assert.equal(await screen.getByRole('heading', { name: contractTitle, exact: true }).count(), 1);
        assert.equal(await screen.getByRole('button', { name: signButton, exact: true }).count(), 1);
        // Language-picker options use their native language names.
        await screen.locator('select').evaluate((select) => { select.hidden = true; });
        assert.doesNotMatch(await screen.innerText(), turkishContractCopy);
      });
    });
  }
}
