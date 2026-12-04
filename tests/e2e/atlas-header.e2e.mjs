import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import { gotoReady } from './_ready.mjs'; // CI-WEB-FLAKE-1 (#1595)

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
  let language;
  const assistantReplies = new Map([
    ['Provider failure', { status: 'failed', error: 'AI_PROVIDER_400' }],
    ['Missing configuration', { error: 'AI_NOT_CONFIGURED' }],
    ['Disabled assistant', { status: 'disabled' }],
    ['Successful answer', { status: 'done', answer: 'Atlas reply' }],
  ]);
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
    if (pathname === '/api/ai/agents') return route.fulfill({
      status, json: agents, headers: { 'x-atlas-fixture': `${role}:${language ?? 'default'}` },
    });
    if (pathname === '/api/auth/session') return route.fulfill({
      json: { authenticated: true, userId: 'atlas-header-operator-fixture', agencyId: null, role },
    });
    if (pathname === '/api/auth/logout') return route.fulfill({ json: {} });
    if (pathname === '/api/ai/assistant/ask') {
      const request = route.request().postDataJSON();
      requests.push(request);
      return route.fulfill({ json: assistantReplies.get(request.question) ?? { answer: 'Atlas reply' } });
    }
    if (pathname.endsWith('/' + recordId)) return route.fulfill({ json: {
      id: recordId, status: 'approved', hotel_name: 'Fixture Hotel',
      check_in: '2026-12-01', check_out: '2026-12-03', total: 100, currency: 'EUR',
    } });
    return route.fulfill({ json: { items: [], modules: {} } });
  });

  const card = page.getByTestId('ai-agent-card').filter({ hasText: 'ATLAS' });
  const toggle = card.getByRole('switch', { name: 'ATLAS' });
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
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(base + '/?page=ai-center');
        await card.waitFor();
        await page.screenshot({ path: join(screenshotDir, `cards-${theme}-${width}.png`), animations: 'disabled' });
        await page.getByTestId('ai-agent-card').filter({ hasText: 'ATLAS' })
          .getByRole('button', { name: 'ATLAS' }).click();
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
    const drawer = page.getByRole('dialog', { name: 'ATLAS' });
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
    for (const [code, title, placeholder, submit] of [
      ['en', 'Owner Assistant', 'Ask about BED4BOOK operations', 'Ask'],
      ['tr', 'İşletme Sahibi Asistanı', 'BED4BOOK operasyonları hakkında soru sorun', 'Sor'],
      ['ar', 'مساعد المالك', 'اسأل عن عمليات BED4BOOK', 'اسأل'],
      ['ru', 'Помощник владельца', 'Спросите об операциях BED4BOOK', 'Спросить'],
    ]) {
      language = code;
      // Distinguish the current signed-in capability response from any unfinished request on the previous page.
      const [capabilities] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === '/api/ai/agents' &&
          response.request().method() === 'GET' && response.headers()['x-atlas-fixture'] === `system_admin:${code}`),
        gotoReady(page, base + '/?page=ai-center', { expect: 'app' }),
      ]);
      assert.equal(capabilities.status(), 200, `${code}: operator capabilities must load`);
      const capability = await capabilities.json();
      assert.equal(capability.configured, true, `${code}: fixture provider must be configured`);
      assert.equal(capability.items.find(item => item.id === atlas.id)?.enabled, true, `${code}: fixture ATLAS must be enabled`);
      await trigger.waitFor({ state: 'visible' });
      await trigger.click();
      assert.equal(await page.locator('html').getAttribute('lang'), code);
      assert.equal(await drawer.getByRole('textbox').getAttribute('placeholder'), placeholder);
      assert.equal(await drawer.getByRole('button', { name: submit, exact: true }).count(), 1);
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
      await page.getByTestId('ai-agent-card').filter({ hasText: 'ATLAS' })
        .getByRole('button', { name: 'ATLAS' }).click();
      assert.equal(await drawer.locator('form h2').textContent(), title);
      assert.equal(await drawer.getByRole('textbox', { name: placeholder }).getAttribute('placeholder'), placeholder);
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
    }
    language = undefined;
    await page.goto(base + '/?page=booking-detail&id=' + recordId);
    await trigger.waitFor();
    assert.equal(await trigger.getAttribute('aria-label'), 'ATLAS');
    await trigger.click();
    const askButton = drawer.getByRole('button', { name: 'Ask', exact: true });
    const replyTexts = {};
    for (const question of assistantReplies.keys()) {
      await drawer.getByRole('textbox').fill(question);
      const response = page.waitForResponse(res => res.url().endsWith('/api/ai/assistant/ask'));
      await askButton.click();
      await (await response).finished();
      await drawer.locator('button[type="submit"]:enabled').waitFor();
      replyTexts[question] = await drawer.locator('.ai-chat-answer').last().textContent();
    }
    assert.deepEqual(replyTexts, {
      'Provider failure': 'AI provider error',
      'Missing configuration': 'AI not configured',
      'Disabled assistant': 'Assistant disabled',
      'Successful answer': 'Atlas reply',
    });
    await drawer.getByRole('textbox').focus();
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    await ask('Check this booking', { screenId: 'booking-detail', recordId });
    await page.getByTestId('nav-bookings').click();
    await ask('What needs attention?', { screenId: 'bookings' });
    for (const width of [1440, 1366, 768, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await trigger.evaluate(el => {
        const icon = el.getBoundingClientRect();
        return icon.left >= 0 && icon.right <= document.documentElement.clientWidth &&
          ['#globalSearchBtn', '#bellBtn', '#userMenuToggle'].every(selector => {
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
    await page.getByTestId('user-menu-toggle').click();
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
      // #830 F4 (tech lead's task, a behaviour change and not a weakened test): a DMC never asks for the operator-only agent list,
      // so no request is expected for master_agency; the operator roles still do.
      const asks = role !== 'master_agency';
      let agentCalls = 0;
      const count = request => { if (request.url().endsWith('/api/ai/agents')) agentCalls++; };
      page.on('request', count);
      const response = asks ? page.waitForResponse(res => res.url().endsWith('/api/ai/agents')) : null;
      await page.goto(base + '/');
      if (response) await (await response).finished();
      else await page.waitForTimeout(600);
      page.off('request', count);
      assert.equal(agentCalls > 0, asks, role + ': /api/ai/agents is requested only by the operator roles');
      await page.locator('#headerNav').waitFor();
      assert.ok(await trigger.isHidden());
    }
    const departmentScreens = [
      ['bookings', 'reservations', 'DESK', 'Is there a problem with this booking?'],
      ['booking-detail', 'reservations', 'DESK', 'Is there a problem with this booking?'],
      ['finance', 'accounting', 'LEDGER', 'Why is this balance outstanding?'],
      ['distribution', 'pricing', 'YIELD', 'Suggest a margin for this hotel'],
      ['hotel-detail', 'pricing', 'YIELD', 'Suggest a margin for this hotel'],
      ['integrations', 'integrations', 'LINK', 'Connection status'],
      ['search', '4scout', 'SCOUT', 'Most searched'],
      ['contract-detail', '4guard', 'GUARD', 'Critical allotments'],
    ];
    const enabled = departmentScreens.map(([, id]) => ({ id, enabled: true }));
    const departmentTrigger = page.getByTestId('department-agent');
    async function visit(screenId, asks = true) {
      const id = screenId.endsWith('-detail') ? recordId : undefined;
      // #830 F4: a DMC makes no /api/ai/agents request (asks = false), so there is no response to wait for
      // CI-WEB-FLAKE-1 (#1595, lead yes with four conditions on #1597): the listeners are registered before goto; the wait keeps its 30 s bound
      // and its URL predicate, and the response's status must be the one the fixture serves. On a miss the message says whether the session
      // answered, whether the agents request left, whether a response came (status), plus the gotoReady report when the app was not ready.
      const seen = { session: null, agentsSent: false, agentsStatus: null };
      const onRequest = request => { if (request.url().endsWith('/api/ai/agents')) seen.agentsSent = true; };
      const onResponse = res => { if (res.url().endsWith('/api/auth/session')) seen.session = res.status(); if (res.url().endsWith('/api/ai/agents')) seen.agentsStatus = res.status(); };
      page.on('request', onRequest); page.on('response', onResponse);
      const response = asks ? page.waitForResponse(res => res.url().endsWith('/api/ai/agents'), { timeout: 30000 }) : null;
      try {
        await gotoReady(page, base + '/?page=' + screenId + (id ? '&id=' + id : ''), { expect: 'app' });
        if (response) {
          const answered = await response;
          await answered.finished();
          assert.equal(answered.status(), status, screenId + ': /api/ai/agents answered with the fixture status');
        } else await page.waitForTimeout(600);
      } catch (error) {
        error.message += `\n[atlas-header visit ${screenId} as ${role}] session answered: ${seen.session ?? 'no'} · agents request sent: ${seen.agentsSent ? 'yes' : 'no'} · agents response: ${seen.agentsStatus ?? 'none'}`;
        throw error;
      } finally { page.off('request', onRequest); page.off('response', onResponse); }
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
      await visit('bookings', role !== 'master_agency');
      assert.ok(await departmentTrigger.isHidden());
    }
    console.log('ATLAS header visibility and request context passed');
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
