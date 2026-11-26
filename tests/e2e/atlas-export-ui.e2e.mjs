// UI-ATLAS-EXPORT (#1122, spec S1-118/119): an ATLAS answer may carry a file reference -> download card in the thread; two starter chips; refusal reason; expired state.
// The ATLAS-EXPORT-1 contract is not merged: the reader is tolerant (data.file | attachment | export), nothing is shown when an answer has no file. API mocked.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { chromium } from 'playwright';
import { expect } from 'playwright/test';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  res.setHeader('Content-Type', types[extname(path)] || 'text/html');
  try { res.end(await readFile(new URL('../../web' + (path === '/' ? '/index.html' : path), import.meta.url))); } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const future = new Date(Date.now() + 3600e3).toISOString(), past = new Date(Date.now() - 3600e3).toISOString();
let next = {};
const asked = [];

async function open(browser, { locale = 'en-US', width = 1440, height = 900 } = {}) {
  const page = await browser.newPage({ locale, viewport: { width, height } });
  await page.route('**/api/**', async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/me') return route.fulfill({ json: {} });
    if (pathname === '/api/auth/session') return route.fulfill({ json: { authenticated: true, role: 'system_admin' } });
    if (pathname === '/api/ai/agents') return route.fulfill({ json: { configured: true, items: [{ id: 'owner-assistant', enabled: true }] } });
    if (pathname === '/api/ai/assistant/ask') { asked.push(JSON.parse(route.request().postData()).question); return route.fulfill({ json: next }); }
    return route.fulfill({ json: { items: [], modules: {} } });
  });
  await page.goto(base + '/?page=ai-center');
  await page.locator('#aiAssistBtn').click();
  return page;
}
const ask = async (page, text) => {
  const drawer = page.getByRole('dialog', { name: 'ATLAS' });
  await drawer.getByRole('textbox').fill(text);
  await drawer.getByRole('button', { name: 'Ask', exact: true }).click();
  return drawer;
};

let browser;
try {
  browser = await chromium.launch();
  // 1. the card: icon, name, filter summary, format, row count, time, one Download button that uses the returned link
  let page = await open(browser);
  const drawer0 = page.getByRole('dialog', { name: 'ATLAS' });
  await expect(drawer0.getByRole('button', { name: 'Sales report this month as Excel' })).toBeVisible();
  await expect(drawer0.getByRole('button', { name: "Today's arrivals as PDF" })).toBeVisible();
  next = { status: 'done', answer: 'Here is the report.', file: { url: '/api/ai/exports/abc123/download', name: 'Sales report November', format: 'xlsx', filters: '01-26 Nov, all DMCs', rows: 128, createdAt: new Date().toISOString(), expiresAt: future } };
  const drawer = await ask(page, 'Sales report this month as Excel');
  const card = drawer.getByTestId('ai-file-card');
  await expect(card).toContainText('Sales report November');
  await expect(card).toContainText('Excel');
  await expect(card).toContainText('128 rows');
  await expect(card).toContainText('all DMCs');
  await expect(drawer.getByTestId('ai-file-download')).toHaveAttribute('href', '/api/ai/exports/abc123/download');
  await expect(drawer.getByTestId('ai-file-download')).toHaveCount(1);
  // 2. expired: text, no button
  next = { status: 'done', answer: 'Old report.', file: { link: '/api/ai/exports/old/download', name: 'Arrivals', format: 'pdf', rows: 9, expiresAt: past } };
  await ask(page, 'Today\'s arrivals as PDF');
  await expect(drawer.getByTestId('ai-file-expired')).toContainText('The link expired. Ask again.');
  await expect(drawer.getByTestId('ai-file-download')).toHaveCount(1); // only the first card has one
  // 3. refusal: the reason in the user's language, no card
  next = { status: 'refused', error: 'EXPORT_FORBIDDEN' };
  await ask(page, 'Export the ledger');
  await expect(drawer.getByText('You are not allowed to export this report.')).toBeVisible();
  // 4. an answer without a file shows nothing new
  const before = await drawer.getByTestId('ai-file-card').count();
  next = { status: 'done', answer: 'Plain answer.' };
  await ask(page, 'Hello');
  await expect(drawer.getByText('Plain answer.')).toBeVisible();
  expect(await drawer.getByTestId('ai-file-card').count()).toBe(before);
  await page.close();
  // 5. Turkish and 390 px (full-screen sheet): no raw keys, the card fits
  page = await open(browser, { locale: 'tr-TR', width: 390, height: 844 });
  next = { status: 'done', answer: 'Rapor hazır.', file: { url: '/x', name: 'Satış raporu', format: 'pdf', rows: 5, expiresAt: future } };
  const tr = page.getByRole('dialog', { name: 'ATLAS' });
  await tr.getByRole('textbox').fill('Rapor ver'); await tr.locator('button[type=submit]').click();
  await expect(tr.getByTestId('ai-file-card')).toContainText('5 satır');
  await expect(tr.getByTestId('ai-file-download')).toHaveText('İndir');
  await expect(tr).not.toContainText(/ai\.file\./);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.close();
  console.log('ok - ATLAS file download card, chips, refusal, expired');
} finally { await browser?.close(); server.close(); }
