import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const origin = 'http://localhost';
const copy = {
  en: ['Search hotels', 'Check-in and check-out dates', 'Next month'],
  tr: ['Otelleri ara', 'Giriş ve çıkış tarihleri', 'Sonraki ay'],
  ar: ['البحث عن الفنادق', 'تاريخا الوصول والمغادرة', 'الشهر التالي'],
  ru: ['Найти отели', 'Даты заезда и выезда', 'Следующий месяц'],
};

const productCopy = {
  en: ['Packages', 'Transfers', 'Tours', 'Flights', 'Flight search', 'One way'],
  tr: ['Paketler', 'Transfer', 'Turlar', 'Uçuşlar', 'Uçuş arama', 'Tek yön'],
  ar: ['الباقات', 'النقل', 'الجولات', 'الرحلات الجوية', 'البحث عن الرحلات الجوية', 'ذهاب فقط'],
  ru: ['Пакеты', 'Трансферы', 'Туры', 'Авиарейсы', 'Поиск авиарейсов', 'В одну сторону'],
};

const bookingCopy = {
  en: ['Offer details', 'Continue to booking', 'Booking information', 'First name', 'Create booking'],
  tr: ['Teklif detayı', 'Rezervasyona geç', 'Rezervasyon bilgileri', 'Ad', 'Rezervasyonu oluştur'],
  ar: ['تفاصيل العرض', 'متابعة الحجز', 'معلومات الحجز', 'الاسم الأول', 'إنشاء الحجز'],
  ru: ['Детали предложения', 'Перейти к бронированию', 'Данные бронирования', 'Имя', 'Создать бронирование'],
};

const recordsCopy = {
  en: ['Bookings', 'Booking records', 'Details', 'Booking details', 'Draft', 'Cancel booking', 'Cancel this booking?'],
  tr: ['Rezervasyonlar', 'Rezervasyon kayıtları', 'Detay', 'Rezervasyon detayı', 'Taslak', 'İptal et', 'Bu rezervasyon iptal edilsin mi?'],
  ar: ['الحجوزات', 'سجلات الحجوزات', 'التفاصيل', 'تفاصيل الحجز', 'مسودة', 'إلغاء الحجز', 'هل تريد إلغاء هذا الحجز؟'],
  ru: ['Бронирования', 'Список бронирований', 'Подробнее', 'Детали бронирования', 'Черновик', 'Отменить бронирование', 'Отменить это бронирование?'],
};

const accountCopy = {
  en: ['Appearance', 'Global search', 'Account security', 'Current password', 'Change password', 'Open menu', 'Notifications'],
  tr: ['Görünüm', 'Global arama', 'Hesap güvenliği', 'Mevcut şifre', 'Şifreyi değiştir', 'Menüyü aç', 'Bildirimler'],
  ar: ['المظهر', 'البحث الشامل', 'أمان الحساب', 'كلمة المرور الحالية', 'تغيير كلمة المرور', 'فتح القائمة', 'الإشعارات'],
  ru: ['Оформление', 'Глобальный поиск', 'Безопасность аккаунта', 'Текущий пароль', 'Изменить пароль', 'Открыть меню', 'Уведомления'],
};

const booking = {
  id: 'sample-booking', booking_no: 'B4B-SAMPLE', hotel_name: 'Sample Hotel', status: 'draft',
  check_in: '2027-01-12', check_out: '2027-01-14', total: 100, currency: 'EUR',
};

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

for (const [language, [submit, calendarName, nextMonth]] of Object.entries(copy)) {
  for (const width of [390, 1440]) {
    test(`agency search, product tabs and hotel booking form in ${language} at ${width}px`, async () => {
      const page = await browser.newPage({ locale: 'en', viewport: { width, height: 900 } });
      try {
        await page.route(origin + '/**', async (route) => {
          const { pathname } = new URL(route.request().url());
          if (pathname === '/api/auth/session') {
            return route.fulfill({ json: { authenticated: true, userId: 'agent', role: 'sub_agency' } });
          }
          if (pathname === '/api/me') return route.fulfill({ json: { language } });
          if (pathname === '/api/agency/searches') {
            const { checkIn, checkOut } = route.request().postDataJSON();
            return route.fulfill({ json: { results: [{
              quoteId: 'sample-quote', hotel: { name: 'Sample Hotel', category: 4 },
              room: { name: 'Standard' }, board: 'RO', checkIn, checkOut,
              rooms: 1, total: 100, currency: 'EUR',
            }] } });
          }
          if (pathname === '/api/agency/bookings') return route.fulfill({ json: { items: [booking] } });
          if (pathname === '/api/agency/bookings/sample-booking') return route.fulfill({ json: booking });
          if (pathname.startsWith('/api/')) return route.fulfill({ json: { items: [] } });
          const file = pathname === '/app/' ? 'index.html' : pathname.slice('/app/'.length);
          try {
            return await route.fulfill({ path: fileURLToPath(new URL('../../web/' + file, import.meta.url)) });
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            return route.fulfill({ status: 404 });
          }
        });
        await page.goto(origin + '/app/');
        const form = page.locator('#searchForm');
        await form.waitFor({ timeout: 5000 });
        assert.equal(await form.getByTestId('search-submit').innerText(), submit);
        await form.getByTestId('search-dates').click();
        const calendar = form.getByRole('group', { name: calendarName, exact: true });
        assert.equal(await calendar.count(), 1, 'calendar should have a localized accessible name');
        assert.equal(await calendar.getByRole('button', { name: nextMonth, exact: true }).count(), 1);
        assert.equal(await page.locator('html').getAttribute('dir'), language === 'ar' ? 'rtl' : 'ltr');

        const day = calendar.locator('.b4b-calendar-grid button').first();
        const date = new Date();
        date.setDate(1);
        assert.equal(await day.getAttribute('aria-label'),
          date.toLocaleDateString(language, { day: 'numeric', month: 'long', year: 'numeric' }));
        const firstWeek = calendar.locator('.b4b-calendar-grid').first().locator('span');
        const first = await firstWeek.first().boundingBox();
        const second = await firstWeek.nth(1).boundingBox();
        assert.ok(language === 'ar' ? first.x > second.x : first.x < second.x);
        const bounds = await calendar.boundingBox();
        assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1,
          'calendar should fit within the viewport');
        await form.getByTestId('search-dates').press('Escape');
        const hotels = await page.getByRole('tab', { selected: true }).innerText();
        const [packages, transfers, tours, flights, flightSearch, oneWay] = productCopy[language];
        for (const name of [packages, transfers, tours, flights]) {
          const tab = page.getByRole('tab', { name, exact: true });
          await tab.click({ timeout: 3000 });
          assert.equal(await tab.getAttribute('aria-selected'), 'true');
          const panel = page.getByRole('tabpanel', { name, exact: true });
          assert.equal(await panel.isVisible(), true);
          assert.equal(await tab.getAttribute('aria-controls'), await panel.getAttribute('id'));
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth
            <= document.documentElement.clientWidth + 1), name + ' should fit within the viewport');
        }
        const flightForm = page.getByRole('form', { name: flightSearch, exact: true });
        await flightForm.getByRole('radio', { name: oneWay, exact: true }).check();
        assert.equal(await flightForm.locator('[name="flights-return"]').isDisabled(), true);
        await page.getByRole('tab', { name: hotels, exact: true }).click();
        await form.getByTestId('search-submit').click();
        const [details, continueBooking, bookingTitle, firstName, createBooking] = bookingCopy[language];
        const result = page.getByTestId('result-card');
        await result.getByRole('button', { name: details, exact: true }).click({ timeout: 3000 });
        await page.getByRole('button', { name: continueBooking, exact: true }).click({ timeout: 3000 });
        assert.equal(await page.getByRole('heading', { name: bookingTitle, exact: true }).count(), 1);
        assert.equal(await page.getByTestId('guest-firstName').getAttribute('name'), 'firstName');
        assert.equal(await page.getByRole('textbox', { name: firstName, exact: true }).first().isVisible(), true);
        assert.equal(await page.getByRole('button', { name: createBooking, exact: true }).isVisible(), true);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth
          <= document.documentElement.clientWidth + 1), 'booking form should fit within the viewport');
        const [bookings, records, detail, heading, status, cancel, confirm] = recordsCopy[language];
        await page.goto(origin + '/app/?page=bookings');
        await page.getByRole('heading', { name: bookings, exact: true }).waitFor({ timeout: 3000 });
        await page.getByRole('heading', { name: records, exact: true }).waitFor({ timeout: 3000 });
        const row = page.getByTestId('booking-row');
        assert.equal(await row.getByRole('cell', { name: status, exact: true }).count(), 1);
        const cells = row.getByRole('cell');
        const bookingNumber = await cells.nth(0).boundingBox();
        const hotelName = await cells.nth(1).boundingBox();
        assert.ok(language === 'ar' ? bookingNumber.x > hotelName.x : bookingNumber.x < hotelName.x);
        await row.getByRole('button', { name: detail, exact: true }).click({ timeout: 3000 });
        await page.getByRole('heading', { name: heading, exact: true }).waitFor({ timeout: 3000 });
        await page.getByRole('button', { name: cancel, exact: true }).click({ timeout: 3000 });
        assert.equal(await page.getByText(confirm, { exact: true }).isVisible(), true);

        await page.goto(origin + '/app/?page=account');
        const [appearance, globalSearch, security, password, changePassword, menu, notifications] = accountCopy[language];
        await page.getByRole('heading', { name: security, exact: true }).waitFor({ timeout: 3000 });
        assert.ok(await page.getByLabel(password, { exact: true }).isVisible());
        assert.ok(await page.getByRole('button', { name: changePassword, exact: true }).isVisible());
        assert.ok(await page.getByRole('combobox', { name: appearance, exact: true }).isVisible());
        const searchButton = page.getByRole('button', { name: globalSearch, exact: true });
        await searchButton.click({ timeout: 3000 });
        const searchPanel = page.getByRole('search', { name: globalSearch, exact: true });
        const searchField = searchPanel.getByRole('searchbox');
        assert.ok(await searchField.evaluate((input) => document.activeElement === input));
        const box = await searchPanel.boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width + 1);
        await searchField.press('Escape');
        assert.equal(await searchButton.getAttribute('aria-expanded'), 'false');
        assert.ok(await searchButton.evaluate((button) => document.activeElement === button));
        const bell = page.getByRole('button', { name: notifications, exact: true });
        await bell.click();
        assert.ok(await page.getByRole('region', { name: notifications, exact: true }).isVisible());
        await bell.press('Escape');
        assert.equal(await bell.getAttribute('aria-expanded'), 'false');
        if (width === 390) {
          const toggle = page.getByRole('button', { name: menu, exact: true });
          await toggle.click();
          const sidebar = page.locator('#sidebar');
          assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
          const bounds = await sidebar.boundingBox();
          assert.equal(Math.round(language === 'ar' ? bounds.x + bounds.width : bounds.x),
            language === 'ar' ? width : 0);
        }
      } finally {
        await page.close();
      }
    });
  }
}
