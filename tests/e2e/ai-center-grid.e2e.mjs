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
    window.aiWrites = [];
    await aiCenter({
      view: () => root,
      session: { user: { role } },
      api: async (path, options) => {
        window.aiRequests.push(path);
        if (options?.method === 'PATCH') {
          window.aiWrites.push({ path, body: options.body });
          return options.body;
        }
        if (path.includes('/agents')) return { configured, items: [
          { id: 'owner-assistant', enabled: true, tokens_today: '1234', last_run_at: '2026-11-20T12:00:00Z' },
          { id: 'pricing', enabled: true, tokens_today: '42' },
        ] };
        if (path === '/api/ai/assistant/ask') return { answer: 'Reply to ' + options.body.question };
        if (path.startsWith('/api/ai/runs?')) {
          return { items: [
            { id: 'run-1', agent_id: 'owner-assistant', status: 'completed', started_at: '2026-11-20T12:00:00Z' },
            { id: 'run-2', agent_id: 'pricing', status: 'completed', started_at: '2026-11-20T12:00:00Z' },
          ] };
        }
        return { items: [
          { id: 'approval-1', agent_id: 'owner-assistant', risk: 'high', summary: 'Review daily brief' },
          { id: 'approval-2', agent_id: 'pricing', risk: 'high', summary: 'Review rate update' },
        ] };
      },
      message: () => {},
      errText: String,
    });
  }, { role, configured, language });
  await render('system_admin');
  const cards = page.getByTestId('ai-agent-card');
  const phaseOne = ['4ATLAS', '4YIELD', '4DESK', '4SCOUT'];
  const ui3Failures = [];
  async function checkUi3(id, test) {
    try {
      await test();
    } catch (error) {
      ui3Failures.push(id + ' ' + error.message);
    }
  }

  await checkUi3('UI-3a', async () => {
    const tabs = page.getByRole('tab');
    const english = await tabs.allTextContents();
    assert.equal(await page.locator('.tabs button').filter({ hasText: /^Approvals$/ }).count(), 1);
    assert.equal(english.length, 5, 'AI Center exposes five tabs');
    assert.equal(await tabs.first().getAttribute('aria-selected'), 'true');
    assert.match(await tabs.first().evaluate(tab => getComputedStyle(tab).backdropFilter), /blur/);
    for (const language of ['tr', 'ar', 'ru']) {
      await render('system_admin', true, language);
      const labels = await tabs.allTextContents();
      assert.equal(labels.length, 5);
      assert.ok(labels.every((label, index) => label.trim() && label !== english[index]), language);
    }
    await tabs.nth(1).click();
    assert.equal(await tabs.nth(1).getAttribute('aria-selected'), 'true');
  });
  await render('system_admin');
  await checkUi3('UI-3b', async () => {
    assert.deepEqual(await cards.getByTestId('ai-agent-name').allTextContents(), phaseOne);
    const boxes = await Promise.all((await cards.all()).map(card => card.boundingBox()));
    assert.ok(boxes.every(box => Math.abs(box.width - box.height) <= 1 && box.y === boxes[0].y));
    await page.setViewportSize({ width: 1024, height: 768 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await checkUi3('UI-3c', async () => {
    const toggle = cards.getByRole('switch', { name: '4YIELD' });
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-checked'), 'false');
    assert.deepEqual(await page.evaluate(() => window.aiWrites), [
      { path: '/api/ai/agents/pricing', body: { enabled: false } },
    ]);
    await render('back_office');
    assert.equal(await cards.getByRole('switch').count(), 0);
  });
  await render('system_admin');
  await checkUi3('UI-3d', async () => {
    const trigger = cards.getByRole('button', { name: '4YIELD' });
    await trigger.click();
    const activity = page.getByRole('dialog');
    await activity.getByText('Review rate update').waitFor();
    await activity.getByText(/completed/i).waitFor();
    assert.equal(await activity.getByText('Review daily brief').count(), 0);
    assert.equal(await activity.getByRole('textbox').count(), 0);
    await page.keyboard.press('Escape');
    assert.ok(await activity.isHidden());
    assert.ok(await trigger.evaluate(el => el === document.activeElement));
  });
  assert.deepEqual(ui3Failures, []);
  await render('system_admin');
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
  await page.getByRole('tab', { name: 'Agent settings' }).click();
  await page.getByTestId('ai-agent-save').first().waitFor();
  await page.getByRole('tab', { name: 'Approvals', exact: true }).click();
  await page.getByTestId('ai-approve').first().waitFor();
  await page.getByRole('tab', { name: 'Runs', exact: true }).click();
  await page.getByRole('button', { name: /owner-assistant · completed/ }).waitFor();
  await render('system_admin', false);
  await atlas.getByRole('button', { name: '4ATLAS' }).click();
  assert.ok(await drawer.getByText('AI provider key is missing.').isVisible());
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
  assert.equal(await cards.count(), phaseOne.length);
  assert.deepEqual(await page.evaluate(() => window.aiRequests), []);
  assert.equal(await page.getByTestId('ai-agent-cost').count(), 0);
  assert.equal(await page.getByTestId('ai-agent-tokens').count(), 0);
  assert.equal(await cards.filter({ hasText: 'Locked' }).count(), phaseOne.length);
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
      assert.equal(await cards.count(), phaseOne.length);
      for (const card of await cards.all()) {
        const trigger = card.locator('.ai-agent-open');
        const agent = await trigger.getAttribute('aria-label');
        const description = scenario + ' ' + agent;
        const bounds = await card.boundingBox();
        check(bounds && Math.abs(bounds.width - bounds.height) <= 1, description + ' card is square');
        check(await backgroundAlpha(card) < 1, description + ' card background is translucent');
        const art = card.locator('.ai-agent-art');
        const icon = art.locator('.ai-agent-icon');
        const name = art.locator(':scope > [data-testid="ai-agent-name"]');
        check(await name.count() === 1, description + ' name is a direct child of the art');
        if (await name.count() === 1) {
          check((await name.textContent()).trim() === agent, description + ' icon shows the full name');
          const label = await name.boundingBox();
          const image = await icon.boundingBox();
          check(label && image && label.x >= image.x - 1 && label.y >= image.y - 1
            && label.x + label.width <= image.x + image.width + 1
            && label.y + label.height <= image.y + image.height + 1,
          description + ' name fits inside the icon');
        }
        check(await backgroundAlpha(art) === 0 && await backgroundAlpha(icon) === 0
          && await backgroundAlpha(icon.locator('image, img')) === 0,
        description + ' icon has no opaque background box');
        check(await art.evaluate(el => getComputedStyle(el).animationName) !== 'none',
          description + ' art animates');
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const art of await cards.locator('.ai-agent-art').all()) {
        check(await art.evaluate(el => getComputedStyle(el).animationName) === 'none',
          scenario + ' art honors reduced motion');
      }
      const trigger = atlas.getByRole('button', { name: '4ATLAS' });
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
  assert.ok(compact.width <= 360 && compact.height <= 480, JSON.stringify(compact));
  assert.equal(await floating.evaluate(el => el.matches(':modal')), false);
  const glassStyle = () => floating.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.backgroundColor, style.backdropFilter, style.colorScheme];
  });
  for (const [theme, background, opaque] of [
    ['light', 'rgba(255, 255, 255, 0.84)', 'rgb(255, 255, 255)'],
    ['dark', 'rgba(29, 31, 40, 0.68)', 'rgb(23, 25, 31)'],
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
