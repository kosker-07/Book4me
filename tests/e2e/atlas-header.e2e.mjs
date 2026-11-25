import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  res.setHeader('Content-Type', types[extname(path)] || 'text/html');
  try {
    res.end(await readFile(new URL('../../web' + (path === '/' ? '/index.html' : path), import.meta.url)));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const atlas = { id: 'owner-assistant', enabled: true };
const configured = { configured: true, items: [atlas] };
const recordId = '00112233-4455-4677-8899-aabbccddeeff';
const requests = [];
const agentUpdates = [];
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ locale: 'en-US' });
  let role = 'system_admin', agents = configured, status = 200;
  let language, assistantFailure;
  let approvals = [];
  await page.route('**/api/**', async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/me') return route.fulfill({ json: { language } });
    if (pathname === '/api/ai/agents/owner-assistant' && route.request().method() === 'PATCH') {
      const update = route.request().postDataJSON();
      agentUpdates.push(update);
      const item = { ...atlas, ...update };
      agents = { ...agents, items: [item] };
      return route.fulfill({ json: item });
    }
    if (pathname === '/api/ai/approvals') return route.fulfill({ json: { items: approvals } });
    if (pathname === '/api/ai/agents') return route.fulfill({ status, json: agents });
    if (pathname === '/api/auth/session') return route.fulfill({ json: { authenticated: true, role } });
    if (pathname === '/api/auth/logout') return route.fulfill({ json: {} });
    if (pathname === '/api/ai/assistant/ask') {
      requests.push(route.request().postDataJSON());
      if (assistantFailure) return route.fulfill(assistantFailure);
      return route.fulfill({ json: { answer: 'Atlas reply' } });
    }
    if (pathname.endsWith('/' + recordId)) return route.fulfill({ json: {
      id: recordId, status: 'approved', hotel_name: 'Fixture Hotel',
      check_in: '2026-12-01', check_out: '2026-12-03', total: 100, currency: 'EUR',
    } });
    return route.fulfill({ json: { items: [], modules: {} } });
  });

  const card = page.getByTestId('ai-agent-card').filter({ hasText: '4ATLAS' });
  const toggle = card.getByRole('switch', { name: '4ATLAS' });
  agents = { configured: true, items: [{ ...atlas, enabled: false }] };
  await page.goto(base + '/?page=ai-center');
  await card.getByText('This agent is disabled.').waitFor();
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  await toggle.click();
  await card.locator('[role="switch"][aria-checked="true"]').waitFor();
  await page.locator('#aiAssistBtn').waitFor();
  await toggle.click();
  await card.locator('[role="switch"][aria-checked="false"]').waitFor();
  await page.locator('#aiAssistBtn').waitFor({ state: 'hidden' });
  assert.deepEqual(agentUpdates, [{ enabled: true }, { enabled: false }]);
  assert.equal(await card.locator('.ai-agent-role').evaluate(el => getComputedStyle(el).whiteSpace), 'normal');

  agents = { ...agents, configured: false };
  await page.reload();
  await card.getByText('AI provider key is missing.').waitFor();
  role = 'back_office';
  await page.reload();
  await card.waitFor();
  assert.equal(await card.getByRole('switch').count(), 0);
  role = 'system_admin';
  agents = configured;

  const screenshotDir = process.env.ATLAS_SCREENSHOTS;
  const baseline = process.env.ATLAS_BASELINE === '1';
  if (screenshotDir) {
    await mkdir(screenshotDir, { recursive: true });
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      for (const [width, height] of [[1440, 900], [1024, 768]]) {
        await page.setViewportSize({ width, height });
        await page.goto(base + '/?page=ai-center');
        await page.evaluate(value => localStorage.setItem('b4b-theme', value), theme);
        await page.reload();
        await card.waitFor();
        await page.screenshot({ path: join(screenshotDir, `cards-${theme}-${width}.png`), animations: 'disabled' });
        await page.getByTestId('ai-agent-card').filter({ hasText: '4ATLAS' })
          .getByRole('button', { name: '4ATLAS' }).click();
        const drawer = page.getByRole('dialog');
        await drawer.getByRole('textbox').fill('Daily brief');
        await drawer.getByRole('button', { name: 'Ask', exact: true }).click();
        await drawer.getByText('Atlas reply').waitFor();
        await page.screenshot({
          path: join(screenshotDir, `${baseline ? 'before' : 'after'}-${theme}-${width}.png`),
          animations: 'disabled',
        });
      }
    }
  }

  if (!baseline) {
    await page.addInitScript(() => localStorage.setItem('b4b-theme', 'dark'));
    await page.setViewportSize({ width: 1440, height: 900 });
    const trigger = page.locator('#aiAssistBtn');
    const drawer = page.getByRole('dialog', { name: '4ATLAS' });
    async function ask(question, context) {
      await trigger.click();
      await drawer.getByRole('textbox').fill(question);
      await drawer.getByRole('button', { name: 'Ask', exact: true }).click();
      await drawer.getByText('Atlas reply').waitFor();
      assert.deepEqual(requests.at(-1), { question, context });
      assert.equal(await drawer.evaluate(el => getComputedStyle(el).backdropFilter), 'blur(18px)');
      await drawer.getByRole('textbox').focus();
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
      await page.locator('#aiAssistBtn:focus').waitFor();
    }
    for (const [code, scope, placeholder, submit] of [
      ['en', 'Daily brief, loss alerts and approvals', 'Ask about BED4BOOK operations', 'Ask'],
      ['tr', 'Günlük özet, zarar uyarıları ve onaylar', 'BED4BOOK operasyonları hakkında soru sorun', 'Sor'],
      ['ar', 'موجز يومي وتنبيهات الخسائر والموافقات', 'اسأل عن عمليات BED4BOOK', 'اسأل'],
      ['ru', 'Сводка дня, предупреждения об убытках и согласования', 'Спросите об операциях BED4BOOK', 'Спросить'],
    ]) {
      language = code;
      await page.goto(base + '/?page=ai-center');
      await trigger.click();
      assert.equal(await page.locator('html').getAttribute('lang'), code);
      assert.equal(await drawer.getByRole('textbox').getAttribute('placeholder'), placeholder);
      assert.equal(await drawer.getByRole('button', { name: submit, exact: true }).count(), 1);
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
      const cardTrigger = card.getByRole('button', { name: '4ATLAS' });
      await cardTrigger.click();
      assert.equal(await drawer.getAttribute('id'), 'header-atlas-drawer');
      assert.equal(await page.locator('dialog[open]').count(), 1);
      assert.equal(await drawer.locator('.ai-chat-scope').textContent(), scope);
      assert.equal(await drawer.getByRole('textbox').getAttribute('placeholder'), placeholder);
      await drawer.getByRole('textbox').fill('Daily brief');
      await drawer.getByRole('button', { name: submit, exact: true }).click();
      await drawer.getByText('Atlas reply').waitFor();
      assert.deepEqual(requests.at(-1), { question: 'Daily brief', context: { screenId: 'ai-center' } });
      await drawer.getByRole('textbox').focus();
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
      await cardTrigger.and(page.locator(':focus')).waitFor();
    }
    language = undefined;
    await page.goto(base + '/?page=booking-detail&id=' + recordId);
    await trigger.waitFor();
    assert.equal(await trigger.getAttribute('aria-label'), '4ATLAS');
    await ask('Check this booking', { screenId: 'booking-detail', recordId });
    await page.getByTestId('nav-bookings').click();
    await ask('What needs attention?', { screenId: 'bookings' });
    for (const width of [1440, 1366, 768, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await trigger.evaluate(el => {
        const icon = el.getBoundingClientRect();
        return icon.left >= 0 && icon.right <= document.documentElement.clientWidth &&
          ['#globalSearchBtn', '#bellBtn', '#themeMode'].every(selector => {
            const other = document.querySelector(selector).getBoundingClientRect();
            return !other.width || icon.right <= other.left || icon.left >= other.right ||
              icon.bottom <= other.top || icon.top >= other.bottom;
          });
      }), 'Atlas fits alongside its neighbors at ' + width);
    }
    await trigger.click();
    await drawer.getByRole('textbox').fill('Daily brief');
    await drawer.getByRole('button', { name: 'Ask', exact: true }).click();
    await drawer.getByText('Atlas reply').waitFor();
    const mobile = await drawer.boundingBox();
    assert.ok(mobile.x >= 0 && mobile.x + mobile.width <= 390);
    const [panel, ...surfaces] = await drawer.evaluate(el => {
      const styles = selector => getComputedStyle(el.querySelector(selector));
      return [getComputedStyle(el).backgroundColor, ...
        ['header', '.card', 'textarea', 'header .ghost', '.ai-chat-answer'].map(selector => {
          const style = styles(selector);
          return [style.color, style.backgroundColor];
        })];
    });
    const luminance = channels => channels.map(value => value / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    const channels = css => css.match(/[0-9.]+/g).map(Number);
    function composite(background, backdrop) {
      const [r, g, b, alpha = 1] = channels(background);
      return [r, g, b].map((value, index) => value * alpha + backdrop[index] * (1 - alpha));
    }
    const panelOnWhite = composite(panel, [255, 255, 255]);
    for (const [text, background] of surfaces) {
      const surface = composite(background, panelOnWhite);
      assert.ok((luminance(channels(text)) + 0.05) / (luminance(surface) + 0.05) >= 4.5);
    }
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    assert.deepEqual(await drawer.evaluate(el => {
      const style = getComputedStyle(el);
      return [style.backdropFilter, style.backgroundColor];
    }), ['none', 'rgb(23, 25, 31)']);
    await page.keyboard.press('Escape');
    await page.getByTestId('logout-button').click();
    await trigger.waitFor({ state: 'hidden' });

    for (const fixture of [
      { role: 'system_admin', agents: { ...configured, configured: false }, status: 200 },
      { role: 'system_admin', agents: { ...configured, items: [{ ...atlas, enabled: false }] }, status: 200 },
      { role: 'system_admin', agents: { ...configured, items: [] }, status: 200 },
      { role: 'system_admin', agents: {}, status: 404 },
      { role: 'back_office', agents: configured, status: 200 },
      { role: 'master_agency', agents: {}, status: 404 },
    ]) {
      ({ role, agents, status } = fixture);
      const response = page.waitForResponse(res => res.url().endsWith('/api/ai/agents'));
      await page.goto(base + '/');
      await (await response).finished();
      await page.locator('#headerNav').waitFor();
      assert.ok(await trigger.isHidden());
    }
    const departmentScreens = [
      ['bookings', 'reservations', '4DESK', 'Is there a problem with this booking?'],
      ['booking-detail', 'reservations', '4DESK', 'Is there a problem with this booking?'],
      ['finance', 'accounting', '4LEDGER', 'Why is this balance outstanding?'],
      ['distribution', 'pricing', '4YIELD', 'Suggest a margin for this hotel'],
      ['hotel-detail', 'pricing', '4YIELD', 'Suggest a margin for this hotel'],
      ['integrations', 'integrations', '4LINK', 'Connection status'],
      ['search', '4scout', '4SCOUT', 'Most searched'],
      ['contract-detail', '4guard', '4GUARD', 'Critical allotments'],
    ];
    const enabled = departmentScreens.map(([, id]) => ({ id, enabled: true }));
    const departmentTrigger = page.getByTestId('department-agent');
    async function visit(screenId) {
      const id = screenId.endsWith('-detail') ? recordId : undefined;
      const response = page.waitForResponse(res => res.url().endsWith('/api/ai/agents'));
      await page.goto(base + '/?page=' + screenId + (id ? '&id=' + id : ''));
      await (await response).finished();
      await page.locator('#pageTitle').waitFor();
      return { screenId, ...(id ? { recordId: id } : {}) };
    }
    role = 'back_office';
    status = 200;
    agents = { configured: true, items: enabled };
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const [screenId, , label, question] of departmentScreens) {
      role = screenId === 'integrations' ? 'system_admin' : 'back_office';
      const context = await visit(screenId);
      await departmentTrigger.click({ timeout: 5000 });
      const chat = page.getByRole('dialog', { name: label });
      await chat.getByRole('button', { name: question, exact: true }).click();
      assert.equal(await chat.getByRole('textbox').inputValue(), question);
      await chat.getByRole('button', { name: 'Ask', exact: true }).click();
      await chat.getByText('Atlas reply').waitFor();
      assert.deepEqual(requests.at(-1), { question, context });
      if (screenId === 'booking-detail' && process.env.DEPARTMENT_SCREENSHOTS) {
        const output = process.env.DEPARTMENT_SCREENSHOTS;
        await mkdir(output, { recursive: true });
        for (const width of [1440, 390]) {
          await page.setViewportSize({ width, height: 900 });
          await page.screenshot({ path: join(output, '4desk-' + width + '.png'), animations: 'disabled' });
        }
        await page.setViewportSize({ width: 1440, height: 900 });
      }
      await page.keyboard.press('Escape');
    }
    for (const fixture of [
      { role: 'back_office', agents: { configured: true, items: [{ id: 'reservations', enabled: true, locked: true }] }, status: 200 },
      { role: 'back_office', agents: { configured: true, items: [{ id: 'reservations', enabled: false }] }, status: 200 },
      { role: 'back_office', agents: { configured: true, items: [] }, status: 200 },
      { role: 'master_agency', agents: {}, status: 404 },
    ]) {
      ({ role, agents, status } = fixture);
      await visit('bookings');
      assert.ok(await departmentTrigger.isHidden());
    }
    role = 'system_admin';
    agents = configured;
    status = 200;
    language = 'tr';
    approvals = [{ risk: 'high' }, { risk: 'low' }];
    const floatingIcon = page.locator('body > #aiAssistBtn');
    const headerIcon = page.locator('#headerAiAssistBtn');
    for (const [width, height] of [[1440, 900], [1024, 768]]) {
      await page.setViewportSize({ width, height });
      await visit('bookings');
      await floatingIcon.waitFor();
      await headerIcon.getByText('2', { exact: true }).waitFor();
      assert.equal(await floatingIcon.evaluate(el => {
        const button = el.cloneNode(true);
        button.querySelector('.ai-agent-icon').remove();
        button.querySelectorAll('[hidden]').forEach(child => child.remove());
        return button.textContent.trim();
      }), '');
      assert.equal(await floatingIcon.evaluate(el => getComputedStyle(el).position), 'fixed');
      assert.equal(await drawer.count(), 0);
      const pageTitle = page.locator('#pageTitle');
      const layout = await pageTitle.boundingBox();
      await floatingIcon.click();
      const compact = await drawer.boundingBox();
      assert.ok(compact);
      assert.ok(Math.abs(compact.width - 360) <= 16 && Math.abs(compact.height - 480) <= 16);
      assert.ok(width - compact.x - compact.width <= 24 && height - compact.y - compact.height <= 24);
      assert.deepEqual(await pageTitle.boundingBox(), layout);
      await drawer.getByRole('button', { name: 'Genişlet', exact: true }).click();
      const expanded = await drawer.boundingBox();
      assert.ok(expanded.width > compact.width && expanded.height > compact.height);
      assistantFailure = {
        status: 503,
        json: { error: 'AI_NOT_CONFIGURED', message: 'Yapay zekâ yapılandırılmamış' },
      };
      await drawer.getByRole('textbox').fill('Günlük özet');
      await drawer.getByRole('button', { name: 'Sor', exact: true }).click();
      await drawer.getByText('Yapay zekâ yapılandırılmamış', { exact: true }).waitFor({ timeout: 5000 });
      assistantFailure = undefined;
      await drawer.getByRole('button', { name: 'Kapat', exact: true }).click();
      assert.notEqual(await headerIcon.evaluate(el => getComputedStyle(el).position), 'fixed');
      await headerIcon.click({ timeout: 5000 });
      await drawer.waitFor();
      assert.equal(await page.locator('dialog[open]').count(), 1);
      assert.equal((await drawer.boundingBox()).width, compact.width);
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
    }
    console.log('4ATLAS launcher, compact chat, and request context passed');
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
