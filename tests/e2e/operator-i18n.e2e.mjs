import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const origin = 'http://operator-i18n.test';
const webRoot = new URL('../../web/', import.meta.url);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
};

// Expected UI copy comes from the parity audit, independently of the app dictionaries.
// CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): "Product & Contracts" is "Product" and "Flight" is "Charter" in every language.
const copy = {
  en: {
    roles: ['System administrator', 'Operations', 'Master agency', 'Agency'],
    chrome: ['Main menu', 'Appearance', 'System', 'Day', 'Night'],
    operator: ['Management', 'Reservations', 'Product', 'Distribution & Pricing',
      'Finance', 'Commercial', 'Operations', 'Charter', 'Integrations', 'Reports', 'HR'],
    routes: ['Company details', 'AI Center', 'Platform branding · Coming soon',
      'Marketplace distribution', 'Finance', 'Transfer · Coming soon', 'Tours · Coming soon'],
    dmc: ['Dashboard', 'My Products', 'My Sub-agencies', 'Credit approvals'],
  },
  ar: {
    roles: ['مسؤول النظام', 'العمليات', 'الوكالة الرئيسية', 'الوكالة'],
    chrome: ['القائمة الرئيسية', 'المظهر', 'النظام', 'نهاري', 'ليلي'],
    operator: ['الإدارة', 'الحجوزات', 'المنتج', 'التوزيع والتسعير',
      'المالية', 'تجاري', 'العمليات', 'تشارتر', 'التكاملات', 'التقارير', 'الموارد البشرية'],
    routes: ['بيانات الشركة', 'مركز الذكاء الاصطناعي', 'العلامة التجارية للمنصة · قريبًا',
      'توزيع السوق', 'المالية', 'النقل · قريبًا', 'الجولات · قريبًا'],
    dmc: ['لوحة التحكم', 'منتجاتي', 'وكالاتي الفرعية', 'موافقات الائتمان'],
  },
  ru: {
    roles: ['Системный администратор', 'Операции', 'Головное агентство', 'Агентство'],
    chrome: ['Главное меню', 'Оформление', 'Системная', 'Дневная', 'Ночная'],
    operator: ['Управление', 'Бронирования', 'Продукт', 'Дистрибуция и цены',
      'Финансы', 'Коммерция', 'Операции', 'Чартер', 'Интеграции', 'Отчёты', 'Кадры'],
    routes: ['Данные компании', 'Центр ИИ', 'Брендинг платформы · Скоро',
      'Дистрибуция на маркетплейсе', 'Финансы', 'Трансфер · Скоро', 'Туры · Скоро'],
    dmc: ['Панель управления', 'Мои продукты', 'Мои субагентства', 'Кредитные одобрения'],
  },
};
// S1.2: every department stays in the menu (unbuilt ones muted); placeholder screens (routes) are hidden, only these route indexes render.
const visibleDepartments = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const visibleRoutes = [0, 1, 3, 4];
const operatorDepartments = ['management', 'reservations', 'product-contracts',
  'distribution-pricing', 'finance', 'commercial', 'operations', 'soon-flight',
  'integrations', 'reports', 'soon-hr'];
const operatorRoutes = ['platform-settings', 'ai-center', 'soon-brand',
  'distribution', 'finance', 'soon-transfer', 'soon-tour'];
const dmcSelectors = ['[data-testid="nav-dashboard"]',
  '[data-testid="nav-department-my-products"] summary',
  '[data-testid="nav-dmc-subagencies"]', '[data-testid="nav-dmc-approvals"]'];

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function withApp(language, width, role, screen, check) {
  const page = await browser.newPage({ locale: language, viewport: { width, height: 900 } });
  const unexpectedRequests = [];
  const browserErrors = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  try {
    const fixtures = {
      '/api/auth/session': { authenticated: true, userId: 'fixture-user', role },
      '/api/me': { language },
      '/api/ai/agents': { items: [] },
      '/api/announcements': { items: [] }, // CHANGED on purpose (#887): the header bell reads the announcements once after login
      '/api/backoffice/bookings': { items: [] },
      '/api/dmc/permissions': { modules: { hotel: true, finance: true } },
      '/api/dmc/subagencies': { items: [] },
      '/api/admin/agencies': { items: [] },
      '/api/admin/users': { items: [] },
    };
    await page.route(origin + '/**', async (route) => {
      const { pathname } = new URL(route.request().url());
      if (Object.hasOwn(fixtures, pathname)) return route.fulfill({ json: fixtures[pathname] });
      const asset = pathname === '/' ? '/index.html' : pathname;
      const type = types[extname(asset)];
      if (type && /^\/(?:assets\/)?[\w.-]+$/.test(asset)) {
        try {
          const body = await readFile(new URL(asset.slice(1), webRoot));
          return route.fulfill({ contentType: type, body });
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      if (pathname.startsWith('/api/')) unexpectedRequests.push(pathname);
      return route.fulfill({ status: 404 });
    });
    await page.goto(origin + '/?page=' + screen);
    await page.locator('#app').waitFor({ state: 'visible' });
    assert.equal(await page.locator('html').getAttribute('lang'), language);
    assert.equal(await page.locator('html').getAttribute('dir'), language === 'ar' ? 'rtl' : 'ltr');
    await check(page);
    assert.deepEqual(browserErrors, [], 'Browser errors');
    assert.deepEqual(unexpectedRequests, [], 'Unexpected API requests');
  } finally {
    await page.close();
  }
}

async function navCopy(page, selectors) {
  return Promise.all(selectors.map((selector) => page.locator(selector).textContent()));
}

for (const [language, expected] of Object.entries(copy)) {
  for (const width of [390, 1440]) {
    test(`Operator navigation and roles in ${language} at ${width}px`, async () => {
      await withApp(language, width, 'system_admin', 'agencies', async (page) => {
        const roleOptions = page.locator('select[name="role"] option');
        await roleOptions.last().waitFor({ state: 'attached' });
        const actual = {
          roles: await roleOptions.allTextContents(),
          chrome: [
            await page.locator('#sidebar').getAttribute('aria-label'),
            ...await navCopy(page, ['.theme-picker span[data-i18n="top.appearance"]', '#themeMode option[value="auto"]',
              '#themeMode option[value="light"]', '#themeMode option[value="dark"]']),
          ],
          departments: await navCopy(page, visibleDepartments.map((i) => operatorDepartments[i]).map((id) =>
            `[data-testid="nav-department-${id}"] summary, button[data-testid="nav-department-${id}"] .nav-label, [data-testid="nav-${id}"]:not(details *)`)),
          routes: await navCopy(page, visibleRoutes.map((i) => operatorRoutes[i]).map((id) => `[data-testid="nav-${id}"]`)),
        };
        assert.deepEqual(actual, {
          roles: expected.roles, chrome: expected.chrome,
          departments: visibleDepartments.map((i) => expected.operator[i]),
          routes: visibleRoutes.map((i) => expected.routes[i]),
        });
      });
    });

    test(`DMC navigation in ${language} at ${width}px`, async () => {
      await withApp(language, width, 'master_agency', 'dmc-subagencies', async (page) => {
        await page.getByTestId('dmc-sub-name').waitFor({ state: 'visible' });
        assert.deepEqual({
          sidebar: await navCopy(page, dmcSelectors),
          heading: await page.locator('#pageTitle').textContent(),
        }, { sidebar: expected.dmc, heading: expected.dmc[2] });
      });
    });
  }
}
