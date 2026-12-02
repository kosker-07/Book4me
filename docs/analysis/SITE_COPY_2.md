# SITE-COPY-2 — corporate site: transfer and CRM sections (TR/EN/AR/RU, claims-safe)

Task #1050, SERHAT docs lane. Base `a39becf4` (`claude/clever-thompson-awnwcc`), 26 Nov 2026.
One file, docs only: no `server/`, no `web/`, no `corporate-site/` edit and no spec edit.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.25 corporate site (line 341,
test IDs S1-240..242 at 347), §S1.27 transfer sale + operations for V1 (line 363, IDs S1-260..269 at
394), §S1.21 CRM (line 255, IDs S1-180..187 at 283), §S1.23 transfer contract upload (line 320).

Supersedes the transfer/CRM half of the earlier site pass: `docs/analysis/SITE_I18N_AR_RU.md`
(PR #773) and `docs/analysis/SITE-COPY.md` (PR #981) were written before transfer and CRM entered V1
(owner decisions 25-26 Nov), so their product copy still reads as roadmap.

## 0. What exists on the site today

`corporate-site/ai-first-solutions.html` renders one `overview` section plus a 15-entry `PRODUCTS`
array, grouped with `LABELS` and `cat` indexes. Two of those entries are the ones this task rewrites:

| id | English title today | problem |
|---|---|---|
| `transfer-services` | "Transfer Services" | body copy is written as intent: "aims to enable", "a vision for AI-assisted operations". Not a claim about V1 |
| `ai-automation` | AI automation | generic; no CRM entry exists at all, so CRM has to be added, not rewritten |

`tours-activities` also exists as a card. Tour sales are **out of V1** (§S1.27 opens with "Tur satışı
... değildir"), so the new copy must not pull tours into either section.

## 1. Transfer section

Anchor: `#transfer-v1`. Replaces the body copy of the `transfer-services` product entry; the card
title stays "Transfer Services" / "Transfer Hizmetleri" so the `cat` grouping does not change.

### TR

- **Başlık:** Transfer artık V1'de: sözleşmeden operasyona tek zincir
- **Madde 1:** Transfer sözleşmenizi yükleyin; fiyat, kapasite ve iptal koşulları acente aramasında görünür.
- **Madde 2:** Acente tek başına veya otel rezervasyonuna bağlı transfer satar; kredi, proforma ve voucher otel rezervasyonuyla aynı kurallarla yürür.
- **Madde 3:** Operasyon paneli günlük geliş ve dönüşleri uçuşa göre listeler; araç, şoför ve karşılama görevlisi atanır, çıktılar indirilebilir.
- **Çağrı:** Transfer akışını görüşmek için DMC hesabınızla giriş yapın

### EN

- **Headline:** Transfers are in V1: one chain from contract to operations
- **Bullet 1:** Upload your transfer contract; price, capacity and cancellation rules show up in agency search.
- **Bullet 2:** An agency sells a transfer on its own or attached to a hotel booking; credit, proforma and voucher follow the same rules as a hotel booking.
- **Bullet 3:** The operations panel lists daily arrivals and departures grouped by flight; vehicles, drivers and greeters are assigned and the lists download.
- **CTA:** Sign in with your DMC account to walk the transfer flow

### AR

- **العنوان:** النقل ضمن الإصدار الأول: سلسلة واحدة من العقد إلى التشغيل
- **البند 1:** ارفع عقد النقل؛ يظهر السعر والسعة وشروط الإلغاء في بحث الوكالة.
- **البند 2:** تبيع الوكالة النقل منفردًا أو مرتبطًا بحجز فندقي؛ وتجري قواعد الرصيد والفاتورة المبدئية والقسيمة كما في الحجز الفندقي.
- **البند 3:** تعرض لوحة التشغيل الوصولات والمغادرات اليومية مجمّعة حسب الرحلة؛ ويُسند السائقون والمركبات والمستقبلون، وتُحمَّل القوائم.
- **الدعوة:** سجّل الدخول بحساب DMC لاستعراض مسار النقل

### RU

- **Заголовок:** Трансферы входят в V1: одна цепочка от договора до операций
- **Пункт 1:** Загрузите договор на трансфер; цена, вместимость и условия отмены видны в поиске агентства.
- **Пункт 2:** Агентство продаёт трансфер отдельно или вместе с бронированием отеля; кредит, проформа и ваучер идут по тем же правилам, что и отель.
- **Пункт 3:** Операционная панель показывает прилёты и вылеты на день с группировкой по рейсу; назначаются машины, водители и встречающие, списки выгружаются.
- **Призыв:** Войдите в аккаунт DMC, чтобы пройти путь трансфера

## 2. CRM section

Anchor: `#crm-v1`. New entry in `PRODUCTS` (there is none today), placed in the same category index
as `ai-automation`. Title per language: "CRM" / "CRM" / "إدارة العلاقات" / "CRM".

### TR

- **Başlık:** CRM: fırsattan rezervasyona, tek kayıtta
- **Madde 1:** Fırsatlar aşamalarla yürür; her aşamada sorumlu ve sonraki adım kayıtlıdır, kaybedilen işte sebep zorunludur.
- **Madde 2:** Müşteri 360 ekranı ciro, kâr, bakiye ve açık vakaları kaynak kayıtlarıyla birlikte gösterir; DMC yalnız kendi alt acentelerini görür.
- **Madde 3:** Rezervasyona bağlı vakalar SLA'ya göre izlenir; süre aşan iş otomatik işaretlenir ve yükseltilir, kural tabanlı hatırlatma e-postası gider.
- **Çağrı:** CRM modülünü paketinizde açtırın, ekibi birlikte kuralım

### EN

- **Headline:** CRM: from first opportunity to booking, on one record
- **Bullet 1:** Opportunities move through stages; each stage keeps its owner and next step, and a lost deal needs a reason.
- **Bullet 2:** Customer 360 shows revenue, profit, balance and open cases next to their source records; a DMC sees only its own sub-agencies.
- **Bullet 3:** Cases attached to a booking are tracked against an SLA; overdue work is flagged and escalated, and rule-based reminder e-mails go out.
- **CTA:** Turn on the CRM module in your package and we set it up with your team

### AR

- **العنوان:** إدارة العلاقات: من أول فرصة إلى الحجز في سجل واحد
- **البند 1:** تنتقل الفرص بين المراحل؛ ولكل مرحلة مسؤول وخطوة تالية، ويستلزم الصفقة الخاسرة سببًا.
- **البند 2:** يعرض سجل العميل 360 الإيراد والربح والرصيد والحالات المفتوحة إلى جانب مستنداتها المصدرية؛ ولا ترى DMC سوى وكالاتها الفرعية.
- **البند 3:** تُتابع الحالات المرتبطة بالحجز وفق اتفاقية مستوى الخدمة؛ فتُعلَّم المتأخرة وتُصعَّد، وتُرسل تذكيرات بالبريد وفق القواعد.
- **الدعوة:** فعّل وحدة إدارة العلاقات في باقتك ونجهّزها مع فريقك

### RU

- **Заголовок:** CRM: от первой возможности до бронирования в одной записи
- **Пункт 1:** Возможности идут по этапам; у этапа есть владелец и следующий шаг, а проигранная сделка требует причины.
- **Пункт 2:** Карточка клиента 360 показывает выручку, прибыль, баланс и открытые обращения рядом с исходными записями; DMC видит только свои субагентства.
- **Пункт 3:** Обращения по брони отслеживаются по SLA; просроченные помечаются и эскалируются, напоминания уходят по правилам.
- **Призыв:** Включите модуль CRM в своём пакете, и мы настроим его с вашей командой

## 3. Claims table

Every sentence above maps to a spec clause. A sentence with no row here does not ship.

| Copy | Spec anchor | What V1 actually ships |
|---|---|---|
| Transfer contract upload, price/capacity/cancellation in agency search | §S1.23 line 320 (S1-200..203); §S1.27 line 366 (S1-260) | contract upload route + priced sale on `feature/trf-sale-1` |
| Transfer sold alone or attached to a hotel booking | §S1.27 "Rezervasyon" bullet, line 368 | `bookings.kind = 'transfer'`, hotel booking optional |
| Credit, proforma and voucher same rules as hotel | §S1.27 line 368; §S1.4 line 81; §S1.9 line 126 | same credit chain and document gates (S1-261) |
| Operations panel, arrivals/departures by flight | §S1.27 point 3 (line 374) | ops board on `feature/trf-ops-1` |
| Vehicle, driver, greeter assignment | §S1.27 point 4 (line 377) | crew assignment, capacity clash warns only |
| Downloadable driver list, pickup list, welcome sign, daily report | §S1.27 point 7 (line 387); §S1.9 | output endpoints take date + airport |
| CRM stages, owner, next step, lost reason | §S1.21 (S1-182) at line 283 | `server/crm/pipeline.ts` stage transitions |
| Customer 360 revenue/profit/balance/cases; DMC sees own sub-agencies only | S1-180 (line 283) | PR #424 (`feat(crm1)`) |
| Booking-linked cases, SLA flag and escalation, rule-based reminders | S1-183 / S1-184 (line 283) | cases PR #465, stall reminder worker |
| CRM needs the module in the package | §S1.6 line 105; `server/permissions.ts:57` | `crm` is toggle-gated and off without a package row |

**Explicitly excluded from both sections** (out of V1, do not imply them):

- Flight package and net fare sale (§S1.17, line 203) - separate clause, not transfer and not CRM.
- Tours and activities sales: §S1.27 opens by excluding "tur satışı". The `tours-activities` card stays as it is, but no new sentence mentions tours.
- Driver mobile app, passenger QR check-in: post-V1 per §S1.27 point 4.
- Marketplace, RateRelay and rebooking: §S1.13, separate product.
- Any number, partner name, price or percentage. §S1.25 test S1-242 allows only permit-listed claims, and the #374/#725 audit forbids figures that the spec does not state.

## 4. Placement note for the site owner (Claude-PC, #725)

The page renders one `overview` section and then the `PRODUCTS` grid, so "which section it sits after"
is a position inside that grid, not a new page section.

| Section | Where it goes | Why |
|---|---|---|
| Transfer | replace the body copy of the existing `transfer-services` entry, keep its `cat` index | the card already exists; only its text is aspirational today |
| CRM | new entry inserted directly after `ai-automation` | CRM is sold as a module next to the AI cards, and §S1.22 already groups AI and CRM in one menu story |
| Order inside the grid | `transfer-services` stays where it is (position 7); CRM is added at position 12 | no re-index of `cat`, so `LABELS` does not change |

Implementation notes:

- Add `#transfer-v1` and `#crm-v1` as `id` anchors on the two entries so the campaign links work, and give each an `<h3>`; the page keeps a single `<h1>` (§S1.25 line 344, S1-241).
- `content.{tr,en,ar,ru}` needs all four blocks. The existing entries use the `### Hero` markdown shape; the four blocks above fit it as headline + three bullets + CTA.
- AR: set `dir="rtl"` and `lang="ar"` on the block, flip any arrow, and drop `text-transform: uppercase` and `letter-spacing` for that block. `B2B`, `DMC`, `CRM`, `SLA`, `V1` stay Latin and need a `dir="ltr"` span inside AR sentences.
- Do not localise the word "V1" or turn it into a date. The owner decision is scope, not availability; if the site must say "available now", that sentence waits for the transfer and CRM PRs to merge.

## 5. Known limits of this copy

1. **Transfer and CRM code is not on base.** `git ls-tree -r origin/<base> server | grep -c transfer` = 0 and CRM lives in open PRs (#424, #465). The copy states V1 scope, which is an owner decision, so it can be written now - but publishing it before those PRs merge would advertise a flow the deploy cannot serve. Say "in V1" until then.
2. **CRM availability depends on data, not on the site.** `fromRow()` (`server/permissions.ts:57`) needs all four: `contract_services` contains `crm`, `package_modules.crm` enabled, a `department_permissions` row for `master_agency` and `agency_module_toggles.crm = true`. No migration seeds a `packages` row or a DMC `crm` department row, so a fresh install answers `403 CRM_NOT_ENABLED` (see `docs/analysis/PERM-MATRIX.md`, PR #860). The CTA "turn on the module" is therefore accurate and honest.
3. **The CTA cannot deep-link today.** `/app/` is the single app entry (`web/index.html:5` mounts `#app` hidden behind login); there is no per-module URL and search state is not in the URL at base (PR #599 adds it). Keep the CTA as "sign in" / "turn on the module".
4. **SEO fields are page-level.** §S1.25 requires one title (<= 60 chars), one description (<= 155), `hreflang` and canonical per page. Two new sections do not need their own meta; they must not add a second `<h1>`.
