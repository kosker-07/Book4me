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
      '/markdown-lite.js': 'markdown-lite.js',
      '/ai-package.js': 'ai-package.js', // CHANGED on purpose (#1200): ai-center.js imports the package panels
      '/query-limits.js': 'query-limits.js', // ... which reuse the usage bar
      '/atlas-auto.js': 'atlas-auto.js', // CHANGED on purpose (#1127): ai-center.js imports the ATLAS panels
      '/list-filter.js': 'list-filter.js', // ... which reuse the CSV download of the shared filter
      '/export-control.js': 'export-control.js', // CHANGED on purpose (#1222 REJ-FIX): query-limits.js History uses the shared Download control (served file list only, no assertion)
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
  page.setDefaultTimeout(5000);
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
  const render = (role, configured = true, language = 'en') => page.evaluate(async ({ role, configured, language }) => {
    const { aiCenter } = await import('/ai-center.js');
    const { setLanguage, equalKeys } = await import('/i18n.js');
    if (!equalKeys()) throw new Error('Translation dictionaries differ');
    setLanguage(language);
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
        if (path.startsWith('/api/ai/runs?')) {
          return { items: [{ id: 'run-1', agent_id: 'owner-assistant', status: 'completed', started_at: '2026-11-20T12:00:00Z' }] };
        }
        return { items: [{ id: 'approval-1', agent_id: 'owner-assistant', risk: 'high', summary: 'Review daily brief' }] };
      },
      message: () => {},
      errText: String,
    });
  }, { role, configured, language });
  await render('system_admin');
  const cards = page.getByTestId('ai-agent-card');
  assert.equal(await cards.count(), 8);
  const atlas = cards.filter({ hasText: 'ATLAS' });
  assert.match(await atlas.innerText(), /On\b/);
  assert.match(await atlas.innerText(), /Pending approvals\s+1/);
  assert.match(await atlas.innerText(), /Tokens today\s+1,234/);
  // #723: the cost line is hidden until the API returns a value (operator-only, AIC1).
  assert.equal(await atlas.getByTestId('ai-agent-cost').count(), 0);
  const drawer = page.getByRole('dialog');
  await atlas.getByRole('button', { name: 'ATLAS' }).click();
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
  assert.ok(await atlas.getByRole('button', { name: 'ATLAS' }).evaluate(el => el === document.activeElement));
  await cards.filter({ hasText: 'GUARD' }).getByRole('button', { name: 'GUARD' }).click();
  assert.ok(await drawer.getByText('Coming soon').isVisible());
  await drawer.getByRole('button', { name: 'Close', exact: true }).click();
  assert.ok(await drawer.isHidden());
  await page.getByRole('tab', { name: 'Agent settings' }).click();
  await page.getByTestId('ai-agent-save').waitFor();
  await page.getByRole('tab', { name: 'Approvals', exact: true }).click();
  await page.getByTestId('ai-approve').waitFor();
  await page.getByRole('tab', { name: 'Runs', exact: true }).click();
  await page.getByRole('button', { name: /ATLAS · Completed/ }).waitFor();
  await render('system_admin', false);
  await atlas.getByRole('button', { name: 'ATLAS' }).click();
  // the drawer shows the missing-key note (ai.missingKey) when the AI provider is not configured
  assert.ok(await drawer.getByText('AI provider key is missing.').isVisible());
  assert.equal(await drawer.getByRole('textbox').count(), 0);
  await drawer.getByRole('button', { name: 'Close', exact: true }).click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await atlas.locator('.ai-agent-glass').evaluate(el => getComputedStyle(el).animationName), 'ai-agent-glow');
  const columns = () => page.getByTestId('ai-agent-grid').evaluate(
    grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length,
  );
  assert.equal(await columns(), 4);
  // #723: compact cards (no longer square): wider than tall, icon on the left.
  const desktopCard = await atlas.boundingBox();
  assert.ok(desktopCard.width > desktopCard.height, 'compact card is wider than tall');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await atlas.locator('.ai-agent-glass').evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.setViewportSize({ width: 800, height: 900 });
  assert.equal(await columns(), 2);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await columns(), 1);
  await render('master_agency');
  assert.equal(await cards.count(), 8);
  // CHANGED on purpose (#1200): a DMC now reads its own quota (GET /api/agency/ai/usage, the only call it may make); every other AI endpoint stays untouched
  assert.deepEqual(await page.evaluate(() => window.aiRequests), ['/api/agency/ai/usage']);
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
  const failures = [];
  function check(condition, description) {
    if (!condition) failures.push(description);
  }
  const backgroundAlpha = locator => locator.evaluate(el => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    context.fillStyle = getComputedStyle(el).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3] / 255;
  });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    for (const language of ['en', 'ar']) {
      const scenario = viewport.width + 'px ' + language;
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await render('system_admin', true, language);
      assert.equal(await page.locator('html').getAttribute('dir'), language === 'ar' ? 'rtl' : 'ltr');
      assert.equal(await cards.count(), 8);
      for (const card of await cards.all()) {
        const trigger = card.locator('.ai-agent-open');
        const agent = await trigger.getAttribute('aria-label');
        const description = scenario + ' ' + agent;
        const bounds = await card.boundingBox();
        check(bounds && bounds.width > bounds.height, description + ' card is compact (wider than tall)');
        check(await backgroundAlpha(card) < 1, description + ' card background is translucent');
        const art = card.locator('.ai-agent-art');
        const icon = art.locator('.ai-agent-icon');
        const name = card.locator('[data-testid="ai-agent-name"]');
        check(await name.count() === 1, description + ' has exactly one name');
        if (await name.count() === 1) {
          check((await name.textContent()).trim() === agent, description + ' shows the full name');
          // #723 owner spec: the name is written on the icon itself (SVG text), the heading is kept for screen readers
          check((await icon.locator('text').textContent()).trim() === agent, description + ' name is written on the icon');
        }
        check(await backgroundAlpha(art) === 0 && await backgroundAlpha(icon) === 0
          && await backgroundAlpha(icon.locator('image, img, rect').first()) === 0,
        description + ' icon has no opaque background box');
        check(await art.evaluate(el => getComputedStyle(el).animationName) !== 'none',
          description + ' art animates');
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const art of await cards.locator('.ai-agent-art').all()) {
        check(await art.evaluate(el => getComputedStyle(el).animationName) === 'none',
          scenario + ' art honors reduced motion');
      }
      const trigger = atlas.getByRole('button', { name: 'ATLAS' });
      await trigger.click();
      assert.ok(await drawer.isVisible());
      check(await drawer.getAttribute('data-testid') === 'ai-chat-drawer', scenario + ' drawer test ID');
      check(await drawer.evaluate(el => getComputedStyle(el).backdropFilter.includes('blur')),
        scenario + ' drawer blurs the backdrop');
      check(await backgroundAlpha(drawer) < 1, scenario + ' drawer background is translucent');
      await page.keyboard.press('Escape');
      assert.ok(await drawer.isHidden());
      assert.ok(await trigger.evaluate(el => el === document.activeElement));
    }
  }
  assert.deepEqual(styleErrors, []);
  assert.deepEqual(failures, []);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => {
    const { createAgentDrawer } = await import('/ai-center.js');
    const { setLanguage } = await import('/i18n.js');
    setLanguage('en');
    document.querySelector('#grid').replaceChildren();
    const trigger = document.createElement('button');
    trigger.textContent = 'Open floating chat';
    const background = document.createElement('button');
    background.textContent = 'Background action';
    background.onclick = () => { background.textContent = 'Background clicked'; };
    document.querySelector('#grid').append(trigger, background);
    const drawer = createAgentDrawer({
      parent: document.body, id: 'header-atlas-drawer', floating: true,
      api: async () => ({}), message: () => {}, errText: String,
    });
    const open = restore => drawer.open({ name: 'ATLAS' }, trigger, { storageKey: 'atlas-test-user', restore });
    trigger.onclick = () => open(false);
    window.restoreAtlas = () => {
      drawer.close({ preserve: true });
      open(true);
    };
  });
  const floatingTrigger = page.getByRole('button', { name: 'Open floating chat' });
  const floating = page.getByTestId('header-atlas-drawer');
  await floatingTrigger.click();
  const compact = await floating.boundingBox();
  // CHANGED on purpose (owner 26 Nov, readable answers): the compact window is 480 px wide and 70% of the screen high (was 360 x 480).
  assert.ok(compact.width >= 479 && compact.width <= 481 && Math.abs(compact.height - page.viewportSize().height * 0.7) <= 2, JSON.stringify(compact));
  assert.equal(await floating.evaluate(el => el.matches(':modal')), false);
  const glassStyle = () => floating.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.backgroundColor, style.backdropFilter, style.colorScheme];
  });
  for (const [theme, background, opaque] of [
    ['light', 'rgba(255, 255, 255, 0.84)', 'rgb(255, 255, 255)'],
    ['dark', 'rgba(29, 31, 40, 0.68)', 'rgb(23, 25, 31)'] // #714 liquid-glass token (owner asked for more visible glass),
  ]) {
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
    assert.deepEqual(await glassStyle(), [background, 'blur(18px)', theme]);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    assert.deepEqual(await glassStyle(), [opaque, 'none', theme]);
    await cdp.send('Emulation.setEmulatedMedia', { features: [] });
    await cdp.detach();
  }
  await page.getByRole('button', { name: 'Background action' }).click();
  assert.ok(await page.getByRole('button', { name: 'Background clicked' }).isVisible());
  await floating.getByRole('button', { name: 'Expand' }).click();
  assert.ok((await floating.boundingBox()).width > compact.width);
  assert.equal(await page.evaluate(() => localStorage.getItem('atlas-test-user')), 'expanded');
  await page.evaluate(() => window.restoreAtlas());
  assert.ok((await floating.boundingBox()).width > compact.width);
  await floating.getByRole('button', { name: 'Collapse' }).focus();
  await page.keyboard.press('Escape');
  assert.ok(await floating.isHidden());
  assert.equal(await page.evaluate(() => localStorage.getItem('atlas-test-user')), 'closed');
  await page.setViewportSize({ width: 390, height: 844 });
  await floatingTrigger.click();
  const mobile = await floating.boundingBox();
  assert.ok(mobile.x >= 0 && mobile.x + mobile.width <= 390);
  console.log('AI Center grid and drawer passed');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
