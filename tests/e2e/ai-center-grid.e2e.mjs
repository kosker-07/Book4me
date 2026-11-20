import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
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
  const styleErrors = [];
  page.on('console', message => {
    if (message.type() === 'error' && message.text().includes('style-src')) styleErrors.push(message.text());
  });
  await page.goto('http://127.0.0.1:' + server.address().port);
  const render = role => page.evaluate(async role => {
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
      api: async path => {
        window.aiRequests.push(path);
        if (path.includes('/agents')) return { configured: true, items: [
          { id: 'owner-assistant', enabled: true, tokens_today: '1234', last_run_at: '2026-11-20T12:00:00Z' },
        ] };
        return { items: [{ agent_id: 'owner-assistant' }] };
      },
      message: () => {},
      errText: String,
    });
  }, role);
  await render('system_admin');
  const cards = page.getByTestId('ai-agent-card');
  assert.equal(await cards.count(), 8);
  const atlas = cards.filter({ hasText: '4ATLAS' });
  assert.match(await atlas.innerText(), /On\b/);
  assert.match(await atlas.innerText(), /Pending approvals.*1/);
  assert.match(await atlas.innerText(), /Tokens today · 1,234/);
  assert.match(await atlas.innerText(), /Cost today · —/);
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
  assert.ok(await atlas.getByText('This agent is not in your package. Ask your operator to enable it.').isVisible());
  console.log('AI Center grid passed');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
