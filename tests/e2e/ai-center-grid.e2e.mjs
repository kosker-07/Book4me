import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    const files = {
      '/ai-center.js': 'ai-center.js',
      '/ai-agent-icons.js': 'ai-agent-icons.js',
      '/i18n.js': 'i18n.js',
      '/styles.css': 'styles.css',
      '/owner-assistant.js': 'owner-assistant.js',
      '/assets/bed4book-ai-icon.png': 'assets/bed4book-ai-icon.png',
    };
    if (path === '/') {
      res.setHeader('Content-Type', 'text/html');
      res.setHeader('Content-Security-Policy', "style-src 'self'");
      res.end('<link rel="stylesheet" href="/styles.css"><main id="grid"></main>');
    } else if (files[path]) {
      const type = path.endsWith('.css') ? 'text/css'
        : path.endsWith('.png') ? 'image/png' : 'text/javascript';
      res.setHeader('Content-Type', type);
      res.end(await readFile(new URL('../../web/' + files[path], import.meta.url)));
    } else {
      res.writeHead(404).end();
    }
  } catch {
    res.writeHead(500).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const screenshotDir = process.env.AI_CENTER_SCREENSHOTS;
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  const capture = width => screenshotDir && page.screenshot({
    path: join(screenshotDir, width + '.png'),
    animations: 'disabled',
  });
  const styleErrors = [];
  page.on('console', message => {
    if (message.type() === 'error' && message.text().includes('style-src')) styleErrors.push(message.text());
  });
  await page.goto('http://127.0.0.1:' + server.address().port);
  const render = (role, configured = true) => page.evaluate(async ({ role, configured }) => {
    const { aiCenter } = await import('/ai-center.js');
    const { setLanguage, equalKeys } = await import('/i18n.js');
    if (!equalKeys()) throw new Error('Translation dictionaries differ');
    setLanguage('en');
    const root = document.querySelector('#grid');
    root.replaceChildren();
    window.aiRequests = [];
    await aiCenter({
      view: () => root,
      session: { user: { role } },
      api: async (path, options) => {
        window.aiRequests.push(path);
        if (path.includes('/agents')) return { configured, items: [
          { id: 'owner-assistant', enabled: true, tokens_today: '1234', last_run_at: '2026-11-20T12:00:00Z' },
        ] };
        if (path === '/api/ai/assistant/ask') return { answer: 'Reply to ' + options.body.question };
        return { items: [{ agent_id: 'owner-assistant' }] };
      },
      message: () => {},
      errText: String,
    });
  }, { role, configured });
  await render('system_admin');
  const cards = page.getByTestId('ai-agent-card');
  assert.equal(await cards.count(), 8);
  const atlas = cards.filter({ hasText: '4ATLAS' });
  assert.match(await atlas.innerText(), /On\b/);
  assert.match(await atlas.innerText(), /Pending approvals.*1/);
  assert.match(await atlas.innerText(), /Tokens today · 1,234/);
  assert.match(await atlas.innerText(), /Cost today · —/);
  const drawer = page.getByRole('dialog');
  await atlas.getByRole('button', { name: '4ATLAS' }).click();
  assert.ok(await drawer.isVisible());
  assert.ok(await page.getByTestId('ai-agent-grid').isVisible());
  await drawer.getByRole('textbox').fill('Daily brief');
  await drawer.getByRole('button', { name: 'Ask', exact: true }).click();
  await drawer.getByText('Reply to Daily brief').waitFor();
  await capture(1440);
  const narrow = await drawer.boundingBox();
  await drawer.getByRole('button', { name: 'Expand' }).click();
  assert.ok((await drawer.boundingBox()).width > narrow.width);
  await page.keyboard.press('Escape');
  assert.ok(await drawer.isHidden());
  assert.ok(await atlas.getByRole('button', { name: '4ATLAS' }).evaluate(el => el === document.activeElement));
  await cards.filter({ hasText: '4GUARD' }).getByRole('button', { name: '4GUARD' }).click();
  assert.ok(await drawer.getByText('Coming soon').isVisible());
  await drawer.getByRole('button', { name: 'Close', exact: true }).click();
  assert.ok(await drawer.isHidden());
  await render('system_admin', false);
  await atlas.getByRole('button', { name: '4ATLAS' }).click();
  assert.ok(await drawer.getByText('AI not configured').isVisible());
  assert.equal(await drawer.getByRole('textbox').count(), 0);
  await drawer.getByRole('button', { name: 'Close', exact: true }).click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await atlas.locator('.ai-agent-glass').evaluate(el => getComputedStyle(el).animationName), 'ai-agent-glow');
  const columns = () => page.getByTestId('ai-agent-grid').evaluate(
    grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length,
  );
  assert.equal(await columns(), 4);
  const desktopCard = await atlas.boundingBox();
  assert.ok(Math.abs(desktopCard.width - desktopCard.height) < 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await atlas.locator('.ai-agent-glass').evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.setViewportSize({ width: 800, height: 900 });
  assert.equal(await columns(), 2);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await columns(), 1);
  await render('master_agency');
  assert.equal(await cards.count(), 8);
  assert.deepEqual(await page.evaluate(() => window.aiRequests), []);
  assert.equal(await page.getByTestId('ai-agent-cost').count(), 0);
  assert.equal(await page.getByTestId('ai-agent-tokens').count(), 0);
  assert.equal(await cards.filter({ hasText: 'Locked' }).count(), 8);
  assert.deepEqual(styleErrors, []);
  await atlas.getByRole('button', { name: 'Upgrade package' }).click();
  assert.ok(await drawer.getByText('This agent is not in your package. Ask your operator to enable it.').isVisible());
  const mobileDrawer = await drawer.boundingBox();
  assert.ok(mobileDrawer.x >= 0 && mobileDrawer.x + mobileDrawer.width <= 390);
  await capture(390);
  await drawer.getByRole('button', { name: 'Close', exact: true }).click();
  assert.ok(await drawer.isHidden());
  assert.equal(await atlas.getByRole('button', { name: 'Upgrade package' }).evaluate(
    el => el === document.activeElement,
  ), true);
  console.log('AI Center grid and drawer passed');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
