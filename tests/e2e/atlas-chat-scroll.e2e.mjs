// Owner 24 Nov: a long 4ATLAS answer must scroll inside the chat window.
// The window must not grow, and the question box and Ask button must stay visible.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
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
const longAnswer = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}: system status detail for the owner.`).join('\n');
const failures = [];
let browser;
try {
  browser = await chromium.launch();
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ locale: 'en-US', viewport });
    let askCount = 0;
    let finishSecondAsk;
    const secondAskPending = new Promise(resolve => { finishSecondAsk = resolve; });
    await page.route('**/api/**', async route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/api/me') return route.fulfill({ json: {} });
      if (pathname === '/api/auth/session') return route.fulfill({ json: { authenticated: true, role: 'system_admin' } });
      if (pathname === '/api/ai/agents') return route.fulfill({ json: { configured: true, items: [{ id: 'owner-assistant', enabled: true }] } });
      if (pathname === '/api/ai/assistant/ask') {
        askCount += 1;
        if (askCount === 2) await secondAskPending;
        return route.fulfill({ json: { status: 'done', answer: longAnswer } });
      }
      return route.fulfill({ json: { items: [], modules: {} } });
    });
    await page.goto(base + '/?page=ai-center');
    const trigger = page.locator('#aiAssistBtn');
    await trigger.click();
    const drawer = page.getByRole('dialog', { name: '4ATLAS' });
    const box = drawer.getByRole('textbox');
    const ask = drawer.getByRole('button', { name: 'Ask', exact: true });
    await box.fill('Show system status');
    await ask.click();
    await drawer.getByText('Line 60:').waitFor({ state: 'attached' });
    const at = `${viewport.width}x${viewport.height}`;
    const layout = await drawer.evaluate(el => {
      const rect = node => node.getBoundingClientRect();
      const answer = el.querySelector('.ai-chat-answer');
      return {
        drawer: rect(el), box: rect(el.querySelector('textarea')), ask: rect(el.querySelector('button[type=submit]')),
        answer: rect(answer), answerScrolls: answer.scrollHeight > answer.clientHeight,
        answerOverflow: getComputedStyle(answer).overflowY, whiteSpace: getComputedStyle(answer).whiteSpace,
        drawerOverflows: el.scrollHeight > el.clientHeight + 1,
        lines: answer.textContent.split('\n').length,
        viewportHeight: innerHeight, viewportWidth: innerWidth,
      };
    });
    const inside = (inner, outer) => inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
    try {
      assert.ok(layout.drawer.top >= -1 && layout.drawer.left >= -1 &&
        layout.drawer.bottom <= layout.viewportHeight + 1 &&
        layout.drawer.right <= layout.viewportWidth + 1, `chat window stays on screen at ${at}`);
      assert.equal(layout.drawerOverflows, false, `the chat window itself does not scroll at ${at}`);
      assert.ok(inside(layout.box, layout.drawer), `question box visible at ${at}`);
      assert.ok(inside(layout.ask, layout.drawer), `Ask button visible at ${at}`);
      assert.ok(inside(layout.answer, layout.drawer), `answer area fits in the chat window at ${at}`);
      assert.ok(layout.answerScrolls && ['auto', 'scroll'].includes(layout.answerOverflow), `long answer scrolls inside its own area at ${at}`);
      assert.equal(layout.lines, 60, `answer contains all 60 lines at ${at}`);
      assert.match(layout.whiteSpace, /^(pre|pre-wrap|pre-line|break-spaces)$/, `answer renders line breaks at ${at}`);
      // The answer area can be scrolled to its last line, and the question box is still visible afterwards.
      const scrolled = await drawer.locator('.ai-chat-answer').evaluate(el => {
        el.scrollTop = el.scrollHeight;
        return el.scrollTop > 0 && el.closest('dialog').scrollTop === 0;
      });
      assert.ok(scrolled, `scrolling the answer leaves the dialog fixed at ${at}`);
      assert.ok(await box.isVisible() && await ask.isVisible(), `question box still visible after scrolling at ${at}`);
      const askRequests = [];
      page.on('request', request => {
        if (new URL(request.url()).pathname === '/api/ai/assistant/ask') {
          askRequests.push(request.postDataJSON().question);
        }
      });
      await box.fill('   ');
      await box.press('Enter');
      await box.fill('Second question');
      await box.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
      await box.press('Shift+Enter');
      assert.equal(await box.inputValue(), 'Second question\n', `Shift+Enter inserts a newline at ${at}`);
      assert.deepEqual(askRequests, [], `empty, composing, and Shift+Enter send nothing at ${at}`);

      const enterRequest = page.waitForRequest('**/api/ai/assistant/ask', { timeout: 3000 });
      await Promise.all([enterRequest, box.press('Enter')]);
      assert.equal(await ask.isDisabled(), true, `Ask is disabled during the request at ${at}`);
      await box.press('Enter');
      assert.deepEqual(askRequests, ['Second question\n'], `Enter sends exactly once at ${at}`);
      finishSecondAsk();
      await drawer.locator('button[type=submit]:enabled').waitFor();

    } catch (error) {
      failures.push(error.message);
    } finally {
      finishSecondAsk();
      await page.close();
    }
  }
  assert.equal(failures.length, 0, failures.join('\n'));
  console.log('atlas chat scroll e2e: PASS');
} finally {
  await browser?.close();
  server.close();
}
