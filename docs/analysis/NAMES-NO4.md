# NAMES-NO4 — visible agent names without the `4`

Owner decision (25 Nov 2026, issue #813): the eight **visible** agent names are
**ATLAS, GUARD, YIELD, DESK, LEDGER, LINK, SCOUT, CARE**. Internal ids keep the `4`
(`4GUARD`, `4desk`, ...) and are always written as code when the text means the code, DB,
API id or file path.

Base measured: `claude/clever-thompson-awnwcc` @ `d7d9b233` (25 Nov 2026).
Lane: docs only. This document changes no `server/` or `web/` file.

## 1. Canonical map

| Agent | Display name (all four languages) | Internal id that keeps the `4` | Module (spec S2 A3) | Status at base |
|---|---|---|---|---|
| AG1 | **ATLAS** | `owner-assistant` (icons map to `owner-assistant`) | `management` | **BASE** |
| AG2 | **GUARD** | `4guard` (icons map to `4guard`) | `hotel` | **PR** #350 |
| AG3 | **DESK** | `4desk` (icons map to `reservations` — wrong agent) | `reservations` | **PARTIAL** |
| AG4 | **LEDGER** | `4ledger` (icons map to `accounting` — wrong agent) | `finance` | **PR** #445 |
| AG5 | **LINK** | `4link` (icons map to `integrations` — wrong agent) | `agent` | **MISSING** |
| AG6 | **SCOUT** | `4scout` (icons map to `4scout`) | `reports` | **BASE** |
| AG7 | **YIELD** | `4yield` (icons map to `pricing` — wrong agent) | `hotel` | **BASE**, not dispatchable |
| AG8 | **CARE** | `4care` (no id in the icons map) | `crm` | **PR** #564/#565/#590 |

Module column from `docs/analysis/SPEC-AI-AUTO.md` (S2 A5-A9 tool allowlists). Status column from
`docs/analysis/AGENTS_gap.md`, measured at base `a2b742e`; only the display names changed here.

## 2. Display name and one-line role per language

Source of truth: `web/i18n.js` `ai.role.<NAME>` — 8 keys x 4 locales = 32 values. The values below
are copied by script from the file, not retyped, so no translation drifts. The key suffix is already
the bare name, so **no i18n key changes** for this decision.

### 2.1 English — `web/i18n.js`:147-154

| Key | Display name | Role line |
|---|---|---|
| `ai.role.ATLAS` | ATLAS | Management assistant — daily brief, loss alerts and owner approval |
| `ai.role.GUARD` | GUARD | Allotment and credit guard |
| `ai.role.YIELD` | YIELD | Price and margin suggestions |
| `ai.role.DESK` | DESK | Reservation follow-up and problem bookings |
| `ai.role.LEDGER` | LEDGER | Finance, reconciliation and collection reminders |
| `ai.role.LINK` | LINK | Supplier monitoring — Hotelbeds errors and timeouts |
| `ai.role.SCOUT` | SCOUT | Search analytics — lost demand and top searches |
| `ai.role.CARE` | CARE | CRM — customer follow-up and satisfaction |

### 2.2 Turkish — `web/i18n.js`:405-412

| Key | Display name | Role line |
|---|---|---|
| `ai.role.ATLAS` | ATLAS | Yönetim asistanı — günlük özet, zarar uyarıları ve işletme sahibi onayı |
| `ai.role.GUARD` | GUARD | Kontenjan ve kredi denetimi |
| `ai.role.YIELD` | YIELD | Fiyat ve kâr marjı önerileri |
| `ai.role.DESK` | DESK | Rezervasyon takibi ve sorunlu rezervasyonlar |
| `ai.role.LEDGER` | LEDGER | Finans, mutabakat ve tahsilat hatırlatmaları |
| `ai.role.LINK` | LINK | Tedarikçi izleme — Hotelbeds hataları ve zaman aşımları |
| `ai.role.SCOUT` | SCOUT | Arama analizi — kayıp talep ve en çok yapılan aramalar |
| `ai.role.CARE` | CARE | CRM — müşteri takibi ve memnuniyeti |

### 2.3 Arabic — `web/i18n.js`:663-670

| Key | Display name | Role line |
|---|---|---|
| `ai.role.ATLAS` | ATLAS | مساعد الإدارة — موجز يومي وتنبيهات الخسائر وموافقة المالك |
| `ai.role.GUARD` | GUARD | مراقبة الحصص والائتمان |
| `ai.role.YIELD` | YIELD | اقتراحات الأسعار وهوامش الربح |
| `ai.role.DESK` | DESK | متابعة الحجوزات ومعالجة مشكلاتها |
| `ai.role.LEDGER` | LEDGER | المالية والتسويات وتذكيرات التحصيل |
| `ai.role.LINK` | LINK | مراقبة الموردين — أخطاء Hotelbeds وانتهاء المهلة |
| `ai.role.SCOUT` | SCOUT | تحليل البحث — الطلب المفقود وعمليات البحث الأكثر شيوعًا |
| `ai.role.CARE` | CARE | إدارة علاقات العملاء — المتابعة وقياس الرضا |

### 2.4 Russian — `web/i18n.js`:948-955

| Key | Display name | Role line |
|---|---|---|
| `ai.role.ATLAS` | ATLAS | Помощник руководителя — ежедневная сводка, предупреждения об убытках и согласование с владельцем |
| `ai.role.GUARD` | GUARD | Контроль квот и кредита |
| `ai.role.YIELD` | YIELD | Рекомендации по ценам и марже |
| `ai.role.DESK` | DESK | Сопровождение бронирований и решение проблем |
| `ai.role.LEDGER` | LEDGER | Финансы, сверка и напоминания об оплате |
| `ai.role.LINK` | LINK | Мониторинг поставщиков — ошибки и тайм-ауты Hotelbeds |
| `ai.role.SCOUT` | SCOUT | Аналитика поиска — упущенный спрос и популярные запросы |
| `ai.role.CARE` | CARE | CRM — сопровождение клиентов и оценка удовлетворённости |

## 3. What keeps the `4`

| Kind | Examples (unchanged) |
|---|---|
| Agent ids | `4guard`, `4yield`, `4desk`, `4ledger`, `4link`, `4scout`, `4care`; ATLAS uses `owner-assistant` |
| Modules | `server/ai/agents/4desk.ts`, `4scout.ts`, `4yield.ts`, and `4guard.ts` / `4ledger.ts` / `4care` on their PRs |
| Migrations | `094_ai_4guard.sql`, `095_ai_agent_4scout.sql`, `096_ai_4yield.sql`, `101_ai_agent_4desk.sql`, `127_ai_agent_4ledger.sql`, `131_ai_agent_4care.sql` |
| Tests | `tests/server/ai-agent-4desk.test.ts`, `-4scout`, `-4yield` (and the guard/ledger/care twins on their PRs) |
| Plan wording | `docs/CODEMAP.md` — 34 matches, every one a file path or symbol heading. Not edited. |

Rule: an id appears in backticks; a display name appears bare.

## 4. `web/i18n.js` keys that still show a 4-name

**None.** `web/i18n.js` has 0 matches for `4ATLAS` ... `4CARE` and for the lowercase ids; `ai.role.*`
(32 values) and `ai.prompt.*` (32 values) are all clean at base.

The `4` the pilot sees is appended at render time:

| Where | Expression | Visible result |
|---|---|---|
| `web/ai-center.js:52` | `add(header, 'h2', '4' + agent.name)` | drawer heading |
| `web/ai-center.js:68` | `title: prompts && "4" + agent.name` | owner-assistant drawer title |
| `web/ai-center.js:124` | `add(art, 'h3', '4' + agent.name)` | card title |
| `web/ai-center.js:149` | `open.setAttribute('aria-label', '4' + agent.name)` | card button aria-label |
| `web/ai-center.js:171` | `toggle.setAttribute('aria-label', '4' + agent.name)` | toggle aria-label |
| `web/app.js:464` | `departmentTrigger.setAttribute("aria-label", "4" + agent.name)` | trigger aria-label |
| `web/app.js:478`, `:487`, `:576` | literal `"4ATLAS"` aria-label | header trigger |

Two e2e files pin the prefixed text and must change with the UI:
`tests/e2e/ai-center-grid.e2e.mjs` (6 assertions, lines 80/86/98/99/110/196) and
`tests/e2e/atlas-header.e2e.mjs` (17 assertions). That is `web/` work — Claude-PC, not this lane.

## 5. Docs changed on this branch

| File | Change | Lines touched |
|---|---|---|
| `docs/BED4BOOK_IS_PLANI.md` | Phase 8a+ list, `**AGn 4NAME**` -> `**AGn NAME**` | 8 |
| `docs/analysis/AGENTS_gap.md` | headline, agent table, dispatch heading, card map, gap list; plus one naming note | 24 display occurrences |

Not changed, with reason:

| Path | Matches | Why not |
|---|---|---|
| `docs/CODEMAP.md` | 34 | all are file paths and symbol headings (internal ids) |
| `docs/BED4BOOK_Sartname_*.md` | 0 | spec text is changed only by Claude; nothing to list |
| `corporate-site/*.md` | 0 | no agent names in the site copy |

## 6. My open PR branches

| PR | Branch @ head | Change |
|---|---|---|
| #670 | `docs/ui0-search-redesign` @ `5e97db00` | mockup HTML (ai-center, tablet-rail, index) and `UI_SEARCH_REDESIGN.md`; the old "rename to the `4*` form" recommendation is inverted, the render-time prefix is named as the defect |
| #740 | `docs/spec-ai-auto` @ `90d322e4` | `SPEC-AI-AUTO.md`: 8 tool-allowlist rows now name the code id in backticks (`4yield`, ...; ATLAS -> `owner-assistant`), plus 2 prose mentions |
| #557 | `docs/rr-gap` @ `971545d6` | none needed: the single hit is the path `server/ai/agents/4yield.ts` |

The scan covered 44 open PRs. Outside my branches the only hits are Claude-PC's
`ui/claude-pc-*` heads: `web/ai-center.js` / `web/app.js` render sites (§4), the two e2e files, and
`docs/CODEMAP.md` on #756/#812 (paths, no edit needed). #714, #756, #778, #807 and #812 are not
touched here.

## 7. For the reviewer

- The decision is a display rule, not a rename: ids, migrations and tests keep the `4`.
- AR and RU role lines are the existing reviewed UI strings, so the table can also serve as the
  source for the Claude-PC pass (#723) without a new translation round.

