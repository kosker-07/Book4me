// Başvuru Paneli (#912): a three-step, click-only application on the home page (what do you look for -> details -> contact). Plain JS, no dependency, no tracking.
// Nothing is requested on load. On submit the request goes to the endpoint named in data-endpoint (the operator panel record, server task pending);
// when that endpoint is missing, unreachable or blocked, the visitor gets a prefilled e-mail instead, so no request is lost and nothing is claimed as sent.
(() => {
  const root = document.querySelector('[data-apply]'); if (!root) return;
  const T = {
    tr: { name: 'Türkçe', dir: 'ltr', title: 'Başvuru Paneli', lead: 'Üç tıkla başvurun: ne aradığınızı seçin, ayrıntıyı belirtin, bize ulaşın.', progress: 'Adım {n} / 3', next: 'Devam', back: 'Geri', send: 'Gönder', language: 'Dil',
      s1: 'Ne arıyorsunuz?', booking: 'Otel rezervasyonu', bookingHint: 'Acentelere özel otel envanteri ve fiyatlar', tech: 'Teknoloji ve entegrasyon', techHint: 'API, XML/JSON, white-label', both: 'Her ikisi', bothHint: 'Rezervasyon ve teknoloji birlikte',
      s2: 'Ayrıntılar', region: 'Hedef bölge', regions: ['Antalya', 'İstanbul', 'Ege', 'Akdeniz dışı Türkiye', 'Yurt dışı'], volume: 'Tahmini aylık hacim', volumes: ['50\'ye kadar rezervasyon', '50 - 200', '200 - 1000', '1000 üzeri'], techTitle: 'Teknoloji ihtiyacı', techs: ['API erişimi', 'XML/JSON entegrasyonu', 'White-label'],
      s3: 'İletişim', company: 'Şirket adı', person: 'Yetkili kişi', email: 'E-posta', phone: 'Telefon', pref: 'Tercih edilen dil', need: 'Şirket adı, yetkili kişi ve e-posta ya da telefon gerekli.',
      thanks: 'Talebiniz alındı', thanksText: 'Ekibimiz 24 saat içinde dönecek.', fallback: 'Talebiniz şu an sisteme kaydedilemedi', fallbackText: 'Hiçbir şey kaybolmadı: aşağıdaki düğme bilgilerinizle hazırlanmış bir e-posta açar.', mail: 'E-posta ile gönder', mailSubject: 'BED4BOOK başvurusu', sending: 'Gönderiliyor…' },
    en: { name: 'English', dir: 'ltr', title: 'Application panel', lead: 'Apply in three clicks: say what you need, add the detail, tell us how to reach you.', progress: 'Step {n} of 3', next: 'Continue', back: 'Back', send: 'Send', language: 'Language',
      s1: 'What are you looking for?', booking: 'Hotel booking', bookingHint: 'Hotel inventory and rates for agencies', tech: 'Technology and integration', techHint: 'API, XML/JSON, white-label', both: 'Both', bothHint: 'Booking and technology together',
      s2: 'Details', region: 'Target region', regions: ['Antalya', 'Istanbul', 'Aegean', 'Other Turkey', 'Outside Turkey'], volume: 'Estimated monthly volume', volumes: ['Up to 50 bookings', '50 - 200', '200 - 1000', 'Over 1000'], techTitle: 'Technology need', techs: ['API access', 'XML/JSON integration', 'White-label'],
      s3: 'Contact', company: 'Company name', person: 'Contact person', email: 'E-mail', phone: 'Phone', pref: 'Preferred language', need: 'Company name, contact person and an e-mail or a phone are required.',
      thanks: 'Your request was received', thanksText: 'Our team will get back to you within 24 hours.', fallback: 'Your request could not be saved right now', fallbackText: 'Nothing is lost: the button below opens an e-mail prepared with your details.', mail: 'Send by e-mail', mailSubject: 'BED4BOOK application', sending: 'Sending…' },
    ar: { name: 'العربية', dir: 'rtl', title: 'لوحة التقديم', lead: 'قدّم بثلاث نقرات: اختر ما تحتاجه، أضف التفاصيل، وأخبرنا كيف نتواصل معك.', progress: 'الخطوة {n} من 3', next: 'متابعة', back: 'رجوع', send: 'إرسال', language: 'اللغة',
      s1: 'ماذا تبحث عنه؟', booking: 'حجز الفنادق', bookingHint: 'مخزون وأسعار فنادق للوكالات', tech: 'التقنية والتكامل', techHint: 'API وXML/JSON والعلامة البيضاء', both: 'كلاهما', bothHint: 'الحجز والتقنية معًا',
      s2: 'التفاصيل', region: 'المنطقة المستهدفة', regions: ['أنطاليا', 'إسطنبول', 'إيجه', 'تركيا (أخرى)', 'خارج تركيا'], volume: 'الحجم الشهري المتوقع', volumes: ['حتى 50 حجزًا', '50 - 200', '200 - 1000', 'أكثر من 1000'], techTitle: 'الحاجة التقنية', techs: ['الوصول إلى API', 'تكامل XML/JSON', 'العلامة البيضاء'],
      s3: 'التواصل', company: 'اسم الشركة', person: 'الشخص المسؤول', email: 'البريد الإلكتروني', phone: 'الهاتف', pref: 'اللغة المفضلة', need: 'اسم الشركة والشخص المسؤول وبريد إلكتروني أو هاتف مطلوبة.',
      thanks: 'تم استلام طلبك', thanksText: 'سيعود فريقنا إليك خلال 24 ساعة.', fallback: 'تعذّر حفظ طلبك الآن', fallbackText: 'لم يضِع شيء: الزر أدناه يفتح رسالة بريد جاهزة بتفاصيلك.', mail: 'إرسال بالبريد', mailSubject: 'طلب تقديم BED4BOOK', sending: 'جارٍ الإرسال…' },
    ru: { name: 'Русский', dir: 'ltr', title: 'Панель заявки', lead: 'Подайте заявку в три клика: выберите, что нужно, уточните детали, оставьте контакты.', progress: 'Шаг {n} из 3', next: 'Далее', back: 'Назад', send: 'Отправить', language: 'Язык',
      s1: 'Что вы ищете?', booking: 'Бронирование отелей', bookingHint: 'Отельный фонд и цены для агентств', tech: 'Технологии и интеграция', techHint: 'API, XML/JSON, white-label', both: 'И то и другое', bothHint: 'Бронирование и технологии вместе',
      s2: 'Детали', region: 'Целевой регион', regions: ['Анталья', 'Стамбул', 'Эгейское побережье', 'Другая Турция', 'За пределами Турции'], volume: 'Ожидаемый месячный объём', volumes: ['До 50 бронирований', '50 - 200', '200 - 1000', 'Свыше 1000'], techTitle: 'Технологическая потребность', techs: ['Доступ к API', 'Интеграция XML/JSON', 'White-label'],
      s3: 'Контакты', company: 'Название компании', person: 'Контактное лицо', email: 'Эл. почта', phone: 'Телефон', pref: 'Предпочитаемый язык', need: 'Нужны название компании, контактное лицо и эл. почта или телефон.',
      thanks: 'Заявка получена', thanksText: 'Наша команда свяжется с вами в течение 24 часов.', fallback: 'Заявку сейчас не удалось сохранить', fallbackText: 'Ничего не потеряно: кнопка ниже откроет письмо с вашими данными.', mail: 'Отправить письмом', mailSubject: 'Заявка BED4BOOK', sending: 'Отправка…' },
  };
  const endpoint = root.dataset.endpoint, mailTo = root.dataset.mailto || 'founder@bed4book.com';
  let lang = T[root.dataset.applyLang] ? root.dataset.applyLang : 'en', step = 1; // data-apply-lang: the site's own language buttons use [data-lang]
  const state = { type: '', regions: new Set(), volume: '', techs: new Set(), company: '', person: '', email: '', phone: '', pref: lang };
  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const typeNeedsBooking = () => state.type === 'booking' || state.type === 'both', typeNeedsTech = () => state.type === 'tech' || state.type === 'both';

  function chip(label, kind, name, checked, onChange) {
    const l = make('label', undefined, 'apply-chip'); const i = make('input'); i.type = kind; i.name = name; i.checked = checked; i.addEventListener('change', () => onChange(i.checked));
    l.append(i, make('span', label)); return l;
  }
  function render() {
    const t = T[lang]; root.dir = t.dir; root.lang = lang; root.replaceChildren();
    const head = make('div', undefined, 'apply-head'); head.append(make('h2', t.title)); head.firstChild.id = 'apply-title';
    const sw = make('div', undefined, 'apply-lang'); sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', t.language);
    for (const code of Object.keys(T)) { const b = make('button', code.toUpperCase(), 'apply-langbtn'); b.type = 'button'; b.lang = code; b.dataset.testid = 'apply-lang-' + code; b.setAttribute('aria-pressed', String(code === lang)); b.addEventListener('click', () => { lang = code; state.pref = state.pref || code; render(); }); sw.append(b); }
    head.append(sw); root.append(head, make('p', t.lead, 'apply-lead'));
    const dots = make('ol', undefined, 'apply-dots'); dots.setAttribute('aria-label', t.progress.replace('{n}', Math.min(step, 3)));
    for (let n = 1; n <= 3; n++) { const d = make('li'); d.className = n < step ? 'done' : n === step ? 'now' : ''; if (n === step) d.setAttribute('aria-current', 'step'); d.setAttribute('aria-label', t.progress.replace('{n}', n)); dots.append(d); }
    if (step <= 3) root.append(dots);
    const body = make('div', undefined, 'apply-body'); body.dataset.testid = 'apply-step-' + step; root.append(body);
    const live = make('p', '', 'apply-error'); live.setAttribute('role', 'alert'); live.dataset.testid = 'apply-error';
    const nav = make('div', undefined, 'apply-nav');
    const mk = (label, cls, fn, testid) => { const b = make('button', label, 'btn ' + cls); b.type = 'button'; b.dataset.testid = testid; b.addEventListener('click', fn); return b; };

    if (step === 1) {
      body.append(make('h3', t.s1));
      const grid = make('div', undefined, 'apply-cards');
      for (const [key, label, hint] of [['booking', t.booking, t.bookingHint], ['tech', t.tech, t.techHint], ['both', t.both, t.bothHint]]) {
        const l = make('label', undefined, 'apply-card glass'); const r = make('input'); r.type = 'radio'; r.name = 'apply-type'; r.value = key; r.checked = state.type === key; r.dataset.testid = 'apply-type-' + key;
        r.addEventListener('click', () => { state.type = key; step = 2; render(); });
        l.append(r, make('strong', label), make('span', hint)); grid.append(l);
      }
      body.append(grid);
    } else if (step === 2) {
      body.append(make('h3', t.s2));
      if (typeNeedsBooking()) {
        const f1 = make('fieldset'); f1.append(make('legend', t.region)); const row = make('div', undefined, 'apply-chips');
        t.regions.forEach((r, i) => row.append(chip(r, 'checkbox', 'region', state.regions.has(i), (c) => { c ? state.regions.add(i) : state.regions.delete(i); }))); f1.append(row);
        const f2 = make('fieldset'); f2.append(make('legend', t.volume)); const row2 = make('div', undefined, 'apply-chips');
        t.volumes.forEach((v, i) => row2.append(chip(v, 'radio', 'volume', state.volume === String(i), () => { state.volume = String(i); }))); f2.append(row2); body.append(f1, f2);
      }
      if (typeNeedsTech()) {
        const f3 = make('fieldset'); f3.append(make('legend', t.techTitle)); const row3 = make('div', undefined, 'apply-chips');
        t.techs.forEach((v, i) => row3.append(chip(v, 'checkbox', 'tech', state.techs.has(i), (c) => { c ? state.techs.add(i) : state.techs.delete(i); }))); f3.append(row3); body.append(f3);
      }
      nav.append(mk(t.back, 'ghost', () => { step = 1; render(); }, 'apply-back'), mk(t.next, 'primary', () => { step = 3; render(); }, 'apply-next'));
    } else if (step === 3) {
      body.append(make('h3', t.s3));
      const f = make('div', undefined, 'apply-fields');
      const field = (label, key, type, auto) => { const l = make('label'); l.append(make('span', label)); const i = make('input'); i.type = type; i.value = state[key]; i.autocomplete = auto; i.dataset.testid = 'apply-' + key; i.addEventListener('input', () => { state[key] = i.value; }); l.append(i); return l; };
      f.append(field(t.company, 'company', 'text', 'organization'), field(t.person, 'person', 'text', 'name'), field(t.email, 'email', 'email', 'email'), field(t.phone, 'phone', 'tel', 'tel'));
      const pl = make('label'); pl.append(make('span', t.pref)); const sel = make('select'); sel.dataset.testid = 'apply-pref';
      for (const code of Object.keys(T)) { const o = make('option', T[code].name); o.value = code; o.selected = state.pref === code; sel.append(o); } sel.addEventListener('change', () => { state.pref = sel.value; }); pl.append(sel); f.append(pl);
      body.append(f);
      nav.append(mk(t.back, 'ghost', () => { step = 2; render(); }, 'apply-back'), mk(t.send, 'primary', submit, 'apply-send'));
    } else if (step === 4) {
      body.append(make('h3', t.thanks), make('p', t.thanksText)); body.dataset.testid = 'apply-thanks';
    } else if (step === 5) {
      body.dataset.testid = 'apply-fallback'; body.append(make('h3', t.fallback), make('p', t.fallbackText));
      const a = make('a', t.mail, 'btn primary'); a.dataset.testid = 'apply-mailto'; a.href = mailtoHref(); body.append(a);
      nav.append(mk(t.back, 'ghost', () => { step = 3; render(); }, 'apply-back')); // every value is kept: the form comes back as it was typed
    }
    root.append(live, nav);
    function submit() {
      if (!state.company.trim() || !state.person.trim() || !(state.email.trim() || state.phone.trim())) { live.textContent = t.need; return; }
      live.textContent = ''; const b = nav.querySelector('[data-testid=apply-send]'); b.disabled = true; b.textContent = t.sending;
      const payload = payloadOf();
      fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .then((r) => { step = r.ok ? 4 : 5; render(); }).catch(() => { step = 5; render(); });
    }
  }
  function payloadOf() {
    const t = T[lang];
    return { type: state.type, details: { regions: [...state.regions].map((i) => T.en.regions[i]), monthlyVolume: state.volume === '' ? null : T.en.volumes[Number(state.volume)], technology: [...state.techs].map((i) => T.en.techs[i]) },
      contact: { company: state.company.trim(), person: state.person.trim(), email: state.email.trim(), phone: state.phone.trim(), language: state.pref }, pageLanguage: lang, source: 'corporate-site' };
  }
  function mailtoHref() {
    const p = payloadOf(), t = T[lang];
    const body = [`${t.s1} ${p.type}`, p.details.regions.length ? `${T.en.region}: ${p.details.regions.join(', ')}` : '', p.details.monthlyVolume ? `${T.en.volume}: ${p.details.monthlyVolume}` : '', p.details.technology.length ? `${T.en.techTitle}: ${p.details.technology.join(', ')}` : '',
      `${T.en.company}: ${p.contact.company}`, `${T.en.person}: ${p.contact.person}`, `${T.en.email}: ${p.contact.email}`, `${T.en.phone}: ${p.contact.phone}`, `${T.en.pref}: ${p.contact.language}`].filter(Boolean).join('\n');
    return 'mailto:' + mailTo + '?subject=' + encodeURIComponent(t.mailSubject) + '&body=' + encodeURIComponent(body);
  }
  // follow the site's own TR / EN toggle (it sets <html lang>); AR and RU stay one click away inside the panel
  const followSite = () => { const l = document.documentElement.lang; if (T[l] && l !== lang) { lang = l; state.pref = l; render(); } };
  new MutationObserver(followSite).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  followSite();
  render();
})();
