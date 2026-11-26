import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const labels = {
  en: {
    sidebar: ['Dashboard', 'Management', 'Reservations', 'AI Center'],
    tabs: ['Agents', 'Approvals', 'Runs', 'Notify rules', 'Agent settings'],
    emptyApprovals: 'No pending approvals',
  },
  tr: {
    sidebar: ['Panel', 'Yönetim', 'Rezervasyonlar', 'Yapay Zekâ Merkezi'],
    tabs: ['Asistanlar', 'Onaylar', 'Çalıştırmalar', 'Bildirim kuralları', 'Asistan ayarları'],
    emptyApprovals: 'Bekleyen onay yok',
  },
  ar: {
    sidebar: ['لوحة التحكم', 'الإدارة', 'الحجوزات', 'مركز الذكاء الاصطناعي'],
    tabs: ['المساعدون', 'الموافقات', 'عمليات التشغيل', 'قواعد الإشعارات', 'إعدادات المساعدين'],
    emptyApprovals: 'لا توجد موافقات معلّقة',
  },
  ru: {
    sidebar: ['Панель управления', 'Управление', 'Бронирования', 'Центр ИИ'],
    tabs: ['Агенты', 'Согласования', 'Запуски', 'Правила уведомлений', 'Настройки агентов'],
    emptyApprovals: 'Нет ожидающих согласований',
  },
};

const web = new URL('../../web/', import.meta.url);
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = new URL(pathname.slice(1) || 'index.html', web);
  if (!file.href.startsWith(web.href)) return res.writeHead(404).end();
  try {
    const data = await readFile(file);
    res.setHeader('Content-Type', types[extname(file.pathname)] || 'application/octet-stream');
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});

let browser;
let base;
before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
});

async function withOperator(language, check) {
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(5000);
  try {
    const profile = {
      role: 'system_admin',
      userId: '00000000-0000-4000-8000-000000000001',
      language,
    };
    await page.route('**/api/**', route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/api/auth/session') return route.fulfill({ json: { ...profile, authenticated: true } });
      if (pathname === '/api/me') return route.fulfill({ json: profile });
      return route.fulfill({ json: { configured: true, items: [] } });
    });
    await page.goto(base + '/?page=ai-center');
    await page.getByTestId('ai-agent-grid').waitFor();
    await check(page);
  } finally {
    await page.close();
  }
}

for (const [language, expected] of Object.entries(labels)) {
  test('UI-2a operator sidebar follows the spec in ' + language, () => withOperator(language, async page => {
    const sidebar = page.locator('#navItems');
    const dashboard = sidebar.getByTestId('nav-dashboard');
    const management = sidebar.getByTestId('nav-department-management');
    const reservations = sidebar.getByTestId('nav-department-reservations');
    assert.deepEqual(await sidebar.locator(':scope > *').evaluateAll(items =>
      items.slice(0, 2).map(item => item.dataset.testid)), ['nav-dashboard', 'nav-department-management']);
    assert.deepEqual([
      await dashboard.innerText(),
      await management.locator('summary').innerText(),
      await reservations.locator('summary').innerText(),
      await management.getByTestId('nav-ai-center').innerText(),
    ], expected.sidebar);
    for (const id of ['nav-soon-hr', 'nav-department-reports', 'nav-department-distribution-pricing']) {
      assert.equal(await sidebar.getByTestId(id).count(), 0, id);
    }
  }));

  test('UI-2b AI Center tabs follow the profile language ' + language, () => withOperator(language, async page => {
    assert.equal(await page.locator('html').getAttribute('lang'), language);
    assert.equal(await page.locator('html').getAttribute('dir'), language === 'ar' ? 'rtl' : 'ltr');
    assert.deepEqual(await page.locator('main .tabs button').allInnerTexts(), expected.tabs);
  }));

  test('UI-2c AI Center approvals use the profile language ' + language, () => withOperator(language, async page => {
    assert.equal(await page.evaluate(async () => (await import('/i18n.js')).equalKeys()), true);
    const approvals = page.locator('main .tabs button').nth(1);
    const response = page.waitForResponse(res => res.url().includes('/api/ai/approvals?state=pending'));
    await Promise.all([response, approvals.click()]);
    const content = approvals.locator('xpath=../following-sibling::*[1]');
    await content.locator('p').waitFor();
    assert.equal(await content.innerText(), expected.emptyApprovals);
  }));
}
