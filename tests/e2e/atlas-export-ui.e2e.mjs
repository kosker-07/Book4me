// UI-ATLAS-EXPORT (#1122, spec S1-118/119): an ATLAS answer may carry a file reference -> download card in the thread; two starter chips; refusal reason; expired state.
// CHANGED on purpose (#1142 review 1-4, lead 29 Nov): the mocks use the server shape of #1229 ExportCard in data.files[] (ATLAS-EXPORT-2), the server refusal
// codes, and the download goes through the app's download() (GET /api/exports/:token, 410 = expired) instead of a bare link. Nothing is shown without a file. API mocked.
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
    if (pathname === '/api/exports/gone') return route.fulfill({ status: 410, json: { error: 'EXPORT_LINK_EXPIRED' } });
    if (pathname.startsWith('/api/exports/')) { fetched.push({ pathname, xrw: route.request().headers()['x-requested-with'] }); return route.fulfill({ status: 200, body: 'a;b\n1;2', headers: { 'content-type': 'text/csv' } }); }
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

const fetched = [];
let browser;
try {
  browser = await chromium.launch();
  // 1. the card: icon, name, filter summary, format, row count, time, one Download button that uses the returned link
  let page = await open(browser);
  const drawer0 = page.getByRole('dialog', { name: 'ATLAS' });
  await expect(drawer0.getByRole('button', { name: 'Sales report this month as Excel' })).toBeVisible();
  await expect(drawer0.getByRole('button', { name: "Today's arrivals as PDF" })).toBeVisible();
  const card0 = (o) => ({ report: 'sales', name: 'Sales report November', format: 'xlsx', rowCount: 128, empty: false, filters: { period: '01-26 Nov', dmc: 'all DMCs' },
    createdAt: new Date().toISOString(), expiresAt: future, downloadUrl: '/api/exports/abc123', ...o });
  next = { status: 'done', answer: 'Here is the report.', files: [card0()] };
  const drawer = await ask(page, 'Sales report this month as Excel');
  const card = drawer.getByTestId('ai-file-card');
  await expect(card).toContainText('Sales report November');
  await expect(card).toContainText('Excel');
  await expect(card).toContainText('128 rows');
  await expect(drawer.getByTestId('ai-file-meta')).toContainText('period: 01-26 Nov · dmc: all DMCs'); // filters printed key: value, never [object Object]
  await expect(card).not.toContainText('[object Object]');
  await expect(drawer.getByTestId('ai-file-download')).toHaveCount(1);
  // the download goes through the app's download() with the session header (the export route is behind authenticate)
  const [file] = await Promise.all([page.waitForEvent('download'), drawer.getByTestId('ai-file-download').click()]);
  expect(file.suggestedFilename()).toBe('Sales report November.xlsx');
  expect(fetched.pop()).toEqual({ pathname: '/api/exports/abc123', xrw: 'bed4book' });
  // 2. expired by time: text, no button; expired by the server (410 EXPORT_LINK_EXPIRED) on click: the same text replaces the button
  next = { status: 'done', answer: 'Old report.', files: [card0({ name: 'Arrivals', format: 'pdf', rowCount: 9, expiresAt: past, downloadUrl: '/api/exports/old' })] };
  await ask(page, 'Today\'s arrivals as PDF');
  await expect(drawer.getByTestId('ai-file-expired')).toContainText('The link expired. Ask again.');
  await expect(drawer.getByTestId('ai-file-download')).toHaveCount(1); // only the first card has one
  next = { status: 'done', answer: 'Report.', files: [card0({ name: 'Gone', downloadUrl: '/api/exports/gone' })] };
  await ask(page, 'Gone report');
  await drawer.getByTestId('ai-file-download').last().click();
  await expect(drawer.getByTestId('ai-file-expired')).toHaveCount(2);
  // 3. empty export: the card says "No rows"
  next = { status: 'done', answer: 'Nothing matched.', files: [card0({ name: 'Empty', rowCount: 0, empty: true })] };
  await ask(page, 'Empty report');
  await expect(drawer.getByTestId('ai-file-meta').last()).toContainText('No rows');
  // 4. the server refusal codes, each in the user's language, no card
  const cards = await drawer.getByTestId('ai-file-card').count();
  for (const [code, text] of [['REPORT_FORBIDDEN', 'You are not allowed to export this report.'], ['REPORT_TOO_LARGE', 'The report is too large for one file.'], ['UNKNOWN_REPORT', 'ATLAS cannot make this report.']]) {
    next = { status: 'refused', error: code };
    await ask(page, 'Export ' + code);
    await expect(drawer.getByText(text, { exact: false })).toBeVisible();
  }
  expect(await drawer.getByTestId('ai-file-card').count()).toBe(cards);
  // an answer without a file shows nothing new
  next = { status: 'done', answer: 'Plain answer.' };
  await ask(page, 'Hello');
  await expect(drawer.getByText('Plain answer.')).toBeVisible();
  expect(await drawer.getByTestId('ai-file-card').count()).toBe(cards);
  await page.close();
  // 5. Turkish and 390 px (full-screen sheet): no raw keys, the card fits
  page = await open(browser, { locale: 'tr-TR', width: 390, height: 844 });
  next = { status: 'done', answer: 'Rapor hazır.', files: [{ report: 'sales', name: 'Satış raporu', format: 'pdf', rowCount: 5, empty: false, filters: {}, createdAt: new Date().toISOString(), expiresAt: future, downloadUrl: '/api/exports/tr1' }] };
  const tr = page.getByRole('dialog', { name: 'ATLAS' });
  await tr.getByRole('textbox').fill('Rapor ver'); await tr.locator('button[type=submit]').click();
  await expect(tr.getByTestId('ai-file-card')).toContainText('5 satır');
  await expect(tr.getByTestId('ai-file-download')).toHaveText('İndir');
  await expect(tr).not.toContainText(/ai\.file\./);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.close();
  console.log('ok - ATLAS file download card, chips, refusal, expired');
} finally { await browser?.close(); server.close(); }
