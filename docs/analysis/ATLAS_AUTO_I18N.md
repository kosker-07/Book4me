# ATLAS-AUTO-I18N — TR / EN / AR / RU string handles for the ATLAS "what I did" feed, undo and emergency stop

Task: #1152 (SERHAT). Spec clause: **S2 A3a** "Operatör ATLAS'ı: bulup getirme ve kendi inisiyatifiyle işlem"
(owner decision 26 Nov 2026, V1). Feeds **UI-ATLAS-AUTO** (#1127, Claude-PC). Worked cases live in the
author's **ATLAS-AUTO-CASES** (#1134); the schema/runner side is in **#1120**.

- Base branch `claude/clever-thompson-awnwcc` at `a924b722`.
- Dictionary measured at that base: `web/i18n.js`, **323 keys per language** (en = tr = ar = ru key sets),
  read with a real module import (`import("/tmp/i18n.mjs")`), not with grep.
- Docs only. No `web/`, `server/` or spec file is changed by this task.
- Visible agent name is **ATLAS**, never "4ATLAS": the `4` is a render-time prefix only, no dictionary value
  contains it (#813). Every string below uses bare `ATLAS`.

## 0. Where the clause lives, and which paragraph each screen serves

**S2 A3a is not on the base branch.** The base spec `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` at `a924b722`
has 92 lines and stops at A3. The A3a text exists at commit **`a485410`** (PR #1120 family), where the file is
108 lines:

| Item | Location at `a485410` |
| --- | --- |
| Clause heading `## A3a — Operatör ATLAS'ı ...` | line 67 |
| Paragraph 1 — finding and fetching (bulup getirme) | line 69 |
| Paragraph 2 — acting on its own: K1/K2/K3/operational (kendi inisiyatifiyle işlem) | line 71-74 |
| Paragraph 3 — always owner approval: credit, money, ledger, loss | line 76 |
| Paragraph 4 — guarantees: policy approval, audit, notify, one-click undo, daily summary, emergency stop | line 78 |
| Test ID line `S2-A3a-T01 .. T07` | line 81 |

So a doc or test that cites "S2 A3a line 67" must say `a485410`, not the base head.

Screen-to-paragraph map, used by every table below:

| Screen | Clause | What the user must be able to read |
| --- | --- | --- |
| Feed list ("ATLAS did") | §4 | every automatic action, its class, its source, when it ran |
| Feed row detail | §2, §4 | what changed, old -> new value, and that audit + notification were produced |
| "Waits for owner" block | §3 | credit / money / ledger / loss always need approval, no setting disables it |
| Undo | §4, `S2-A3a-T06` | confirm, done, not possible any more |
| Emergency stop | §4, `S2-A3a-T05` | stop everything, and the resulting state banner |
| Policy limits | §2 K3, `S2-A3a-T03` | the three limits the owner sets, and what happens outside them |
| Empty / error states | `S2-A3a-T07` | AI off, quota full, provider error, nothing done yet |

## 1. Terms (fixed once, used in all four languages)

| Concept | TR | EN | AR | RU | Note |
| --- | --- | --- | --- | --- | --- |
| The operator agent | ATLAS | ATLAS | ATLAS | ATLAS | Brand token, identical in all four (no `4`, no transliteration). |
| Automatic action | Otomatik işlem | Automatic action | إجراء تلقائي | Автоматическое действие | The unit of the feed. Not "görev" (that is a human task). |
| Action class K1/K2 | Stop-sale / kontenjan | Stop-sale / allotment | إيقاف البيع / الحصة | Стоп-продажа / квота | Kept as the spec letters: `K1`, `K2`, `K3` stay Latin in every language. |
| Action class K3 | Fiyat ve marj | Price and margin | السعر والهامش | Цена и наценка | SPO, promotion, early booking, rate plan, margin/markup. |
| Owner | Owner | Owner | المالك | Владелец | The spec fixes the English word for the operator's top role. TR copy keeps "Owner". |
| Policy (autonomy settings) | Owner politikası | Owner policy | سياسة المالك | Политика владельца | Never "özerklik" in the UI: the spec calls it the owner's policy. |
| Undo | Geri al | Undo | تراجع | Отменить | One click, `S2-A3a-T06`. |
| Emergency stop | Acil durdurma | Emergency stop | إيقاف طارئ | Аварийная остановка | Stops all automatic work, everything falls back to approval. |
| Daily summary | Günlük özet | Daily summary | الملخص اليومي | Дневная сводка | Sent to the owner per §4. |
| Source of the action | Kaynak | Source | المصدر | Источник | The audit line names it: trigger, rule or schedule. |

Rule that overrides style below: internal names (keys, columns, API fields, audit events) stay **English**;
only the four display values are localised (S1.1).

## 2. Key namespace and naming contract

New family `atlasAuto.*`. At `a924b722` there is no `atlas`, `undo`, `policy` or `emergency` key at all
(`grep -c '"atlas\|"undo\|"policy\|"emergency' web/i18n.js` = 0), so every key below is new unless it is
listed in §8 as reuse.

- `atlasAuto.feed.*` — feed header, subtitle, the audit line, the empty state.
- `atlasAuto.class.*` — the five class chips (K1, K2, K3, operational, needs owner).
- `atlasAuto.act.*` — one row per action kind, the sentence the feed prints.
- `atlasAuto.owner.*` — "waits for owner" texts per money-ish domain.
- `atlasAuto.undo.*` — button, confirm, done, not possible.
- `atlasAuto.stop.*` — emergency stop confirm and state.
- `atlasAuto.policy.*` — the three limits and their help text.
- `atlasAuto.err.*` — AI off, quota, provider, generic load failure.

Placeholders are `{x}` (value), `{hotel}`, `{date}`, `{agency}`, `{count}`, `{class}`. `t()` in
`web/i18n.js:1292` is a flat map lookup with **no interpolation helper**: `t(key, locale = language)` returns
`dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key`. The caller replaces placeholders today, or a
future `fmt(key, vars)` does. Do not ship a string that renders `{hotel}` on screen.

Numbers and dates stay as the caller formats them today (the panel already prints TR dates and two-decimal
money). A price change in a feed row is money: format it in minor units and keep the currency code visible
(`{x} EUR`), never a bare percentage where the spec asks for the new value.

## 3. Table A — feed shell (§4)

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasAuto.feed.title` | ATLAS'ın yaptıkları | What ATLAS did | ما فعله ATLAS | Что сделал ATLAS | Panel title. Same words in the daily summary mail. |
| `atlasAuto.feed.subtitle` | Owner politikasına göre otomatik uygulandı | Applied automatically under the owner policy | نُفِّذ تلقائيًا وفق سياسة المالك | Применено автоматически по политике владельца | One line under the title; also the feed tab `aria-label` helper. |
| `atlasAuto.feed.auto` | Otomatik | Automatic | تلقائي | Авто | Chip on rows that ran without a question (`S2-A3a-T02`). |
| `atlasAuto.feed.approved` | Owner onayıyla | Owner approved | بموافقة المالك | С одобрения владельца | Chip on rows that waited for the policy approval. |
| `atlasAuto.feed.source` | Kaynak: {x} | Source: {x} | المصدر: {x} | Источник: {x} | `{x}` = trigger / rule / schedule name. §4 audit wording. |
| `atlasAuto.feed.auditLine` | ATLAS, owner politikası, kaynak: {x} | ATLAS, owner policy, source: {x} | ATLAS، سياسة المالك، المصدر: {x} | ATLAS, политика владельца, источник: {x} | The exact audit sentence the spec fixes in §4. One key so the audit text cannot drift per screen. |
| `atlasAuto.feed.dailySummary` | Günlük özet gönderildi | Daily summary sent | أُرسل الملخص اليومي | Дневная сводка отправлена | Footer row after the summary job; also the mail subject line. |
| `atlasAuto.feed.empty` | ATLAS henüz kendi başına bir iş yapmadı. | ATLAS has not acted on its own yet. | لم يقم ATLAS بأي إجراء من تلقاء نفسه بعد. | ATLAS пока не выполнял действий самостоятельно. | Empty state, distinct from the load error (§7). Must not read like a failure. |
| `atlasAuto.feed.emptyHint` | Otomatik işlem başladığında burada görünür ve geri alınabilir. | Automatic actions appear here and can be undone. | تظهر الإجراءات التلقائية هنا ويمكن التراجع عنها. | Автоматические действия появятся здесь, их можно отменить. | Second empty line; tells the user what the screen will do. |

## 4. Table B — class chips and the action sentences (§2)

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasAuto.class.K1` | K1 · Stop-sale | K1 · Stop-sale | K1 · إيقاف البيع | K1 · Стоп-продажа | Class chip. `K1` stays Latin in all four. |
| `atlasAuto.class.K2` | K2 · Kontenjan / release | K2 · Allotment / release | K2 · الحصة / الإفراج | K2 · Квота / релиз | Same rule. |
| `atlasAuto.class.K3` | K3 · Fiyat ve marj | K3 · Price and margin | K3 · السعر والهامش | K3 · Цена и наценка | Same rule. |
| `atlasAuto.class.ops` | Operasyonel | Operational | تشغيلي | Операционное | Alerts, follow-up mail, cases, reports. |
| `atlasAuto.class.owner` | Onay bekliyor | Needs owner approval | بانتظار موافقة المالك | Нужно одобрение владельца | Chip for the §3 block, never for an applied action. |
| `atlasAuto.act.stopSaleOn` | Stop-sale koydu: {hotel} · {date} | Put stop-sale: {hotel} · {date} | أوقف البيع: {hotel} · {date} | Поставил стоп-продажу: {hotel} · {date} | K1 row. Keep hotel name and date; never a bare id. |
| `atlasAuto.act.stopSaleOff` | Stop-sale kaldırdı: {hotel} · {date} | Lifted stop-sale: {hotel} · {date} | أزال إيقاف البيع: {hotel} · {date} | Снял стоп-продажу: {hotel} · {date} | K1 row. |
| `atlasAuto.act.allotment` | Kontenjan {x} -> {count} olarak ayarlandı: {hotel} · {date} | Allotment set {x} -> {count}: {hotel} · {date} | ضُبطت الحصة {x} -> {count}: {hotel} · {date} | Квота изменена {x} -> {count}: {hotel} · {date} | K2 row. Old value is required by the undo preview. |
| `atlasAuto.act.release` | Release {count} güne çekildi: {hotel} | Release shortened to {count} days: {hotel} | تم تقليص الإفراج إلى {count} يوم: {hotel} | Релиз сокращён до {count} дн.: {hotel} | K2 row. `release_days` is per contract (`022_occupancy_pricing.sql:9`). |
| `atlasAuto.act.spo` | SPO eklendi: {hotel} · {x} | SPO added: {hotel} · {x} | أُضيف عرض خاص: {hotel} · {x} | Добавлено спецпредложение: {hotel} · {x} | K3 row. |
| `atlasAuto.act.promo` | Promosyon açıldı: {hotel} · {x} | Promotion opened: {hotel} · {x} | فُتحت الحملة: {hotel} · {x} | Акция открыта: {hotel} · {x} | K3 row. |
| `atlasAuto.act.earlyBooking` | Erken rezervasyon penceresi açıldı: {hotel} · {count} gün | Early-booking window opened: {hotel} · {count} days | فُتحت نافذة الحجز المبكر: {hotel} · {count} يوم | Открыто раннее бронирование: {hotel} · {count} дн. | K3 row. |
| `atlasAuto.act.ratePlan` | Fiyat planı değişti: {hotel} · {x} | Rate plan changed: {hotel} · {x} | تغيّرت خطة السعر: {hotel} · {x} | Изменён тарифный план: {hotel} · {x} | K3 row. |
| `atlasAuto.act.margin` | Marj {x} olarak değişti: {hotel} | Margin changed to {x}: {hotel} | تغيّر الهامش إلى {x}: {hotel} | Наценка изменена на {x}: {hotel} | K3 row. The limit check is `S2-A3a-T03`; outside the limit the row is a "waits for owner" row instead. |
| `atlasAuto.act.alert` | Uyarı gönderdi: {x} | Alert sent: {x} | أُرسل تنبيه: {x} | Отправлено предупреждение: {x} | Operational row. |
| `atlasAuto.act.followUp` | Takip e-postası gönderdi: {agency} | Follow-up e-mail sent: {agency} | أُرسلت رسالة متابعة: {agency} | Отправлено письмо-напоминание: {agency} | Operational row. |
| `atlasAuto.act.case` | Vaka açtı: {x} | Case opened: {x} | فُتحت حالة: {x} | Создано обращение: {x} | Operational row; covers open / assign / escalate with `{x}` = the verb-free case title. |
| `atlasAuto.act.report` | Rapor hazırladı: {x} | Report prepared: {x} | أُعدّ تقرير: {x} | Подготовлен отчёт: {x} | Operational row; the file link is the S1-118/S1-119 download. |

Rule for this table: every row is a **sentence the feed prints**, so each one carries the object (`{hotel}`,
`{agency}`) and at least one value. A row that says only "Kontenjan değişti" hides what the undo will restore
and fails `S2-A3a-T06` in review.

## 5. Table C — "waits for owner" (§3, never automatic)

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasAuto.owner.title` | Onayınızı bekliyor | Waiting for your approval | بانتظار موافقتك | Ожидает вашего одобрения | Block title. Same block also serves `S2-A3a-T04`. |
| `atlasAuto.owner.credit` | Kredi: {agency} · {x} | Credit: {agency} · {x} | الائتمان: {agency} · {x} | Кредит: {agency} · {x} | Limit, over-limit approval, term. No policy can automate it. |
| `atlasAuto.owner.money` | Para hareketi: {x} | Money movement: {x} | حركة مالية: {x} | Движение денег: {x} | Collection, payment, refund, compensation, penalty waiver. |
| `atlasAuto.owner.ledger` | Defter kaydı: {x} | Ledger entry: {x} | قيد دفتر الأستاذ: {x} | Запись в книге: {x} | Finance/ledger writes. |
| `atlasAuto.owner.loss` | Zarar doğuran işlem: {x} | Loss-making operation: {x} | عملية مُخسِّرة: {x} | Убыточная операция: {x} | `S1-174`, A5 K4. The row must say why it is loss-making. |
| `atlasAuto.owner.fixed` | Bu işlem hiçbir ayarda otomatik olmaz. | This never becomes automatic, in any setting. | لا يصبح هذا تلقائيًا في أي إعداد. | Это не становится автоматическим ни при каких настройках. | Static line in the block. This is the sentence that answers the owner's first question. |
| `atlasAuto.owner.prepared` | ATLAS hazırladı, onayınızla uygulanır. | ATLAS prepared it; it runs with your approval. | أعدّه ATLAS ويُنفَّذ بموافقتك. | ATLAS подготовил; выполнится после одобрения. | §3 "hazırlar ve onay kuyruğuna koyar". Links to the approval queue. |

## 6. Table D — undo (`S2-A3a-T06`)

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasAuto.undo.button` | Geri al | Undo | تراجع | Отменить | Row action, one click. |
| `atlasAuto.undo.confirmTitle` | Bu işlem geri alınacak | This action will be undone | سيتم التراجع عن هذا الإجراء | Действие будет отменено | Confirm dialog title. Names the action from the row, do not repeat the whole sentence. |
| `atlasAuto.undo.confirmBody` | Önceki durum geri kurulacak: {x}. Bu arada yapılan rezervasyonlar korunur. | The previous state will be restored: {x}. Reservations made in the meantime are kept. | ستُستعاد الحالة السابقة: {x}. تُحفظ الحجوزات التي تمت في الأثناء. | Прежнее состояние будет восстановлено: {x}. Брони, сделанные за это время, сохраняются. | The second sentence is the promise `S2-A3a-T06` tests; do not drop it as "too long". |
| `atlasAuto.undo.confirm` | Geri al | Undo | تراجع | Отменить | Confirm button. Same word as the row action so the dialog reads consistently. |
| `atlasAuto.undo.done` | Geri alındı | Undone | تم التراجع | Отменено | Success toast; also the new feed row that records the undo. |
| `atlasAuto.undo.tooLate` | Artık geri alınamaz: {x} | Cannot be undone any more: {x} | لا يمكن التراجع بعد الآن: {x} | Отменить уже нельзя: {x} | `{x}` = the reason (date passed, overwritten by a later action). Shown instead of the button, not as an error. |
| `atlasAuto.undo.blocked` | Geri alma rezervasyonu bozacağı için durduruldu. | Undo stopped because it would break a reservation. | أُوقف التراجع لأنه سيلغي حجزًا. | Отмена остановлена: она нарушила бы бронь. | The honest refusal: the spec protects the reservations, so undo cannot always win. |

## 7. Table E — emergency stop and policy limits (§4, `S2-A3a-T03`/`T05`)

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasAuto.stop.button` | Acil durdurma | Emergency stop | إيقاف طارئ | Аварийная остановка | Always visible, top right of the feed. |
| `atlasAuto.stop.confirmTitle` | ATLAS'ın bütün otomatik işleri durdurulsun mu? | Stop all of ATLAS's automatic work? | هل تريد إيقاف كل أعمال ATLAS التلقائية؟ | Остановить все автоматические действия ATLAS? | One click, so the dialog is the safety gate. |
| `atlasAuto.stop.confirmBody` | Durdurulduktan sonra hiçbir işlem otomatik uygulanmaz; her şey onaya döner. | After the stop nothing runs automatically; everything falls back to approval. | بعد الإيقاف لا يُنفَّذ أي إجراء تلقائيًا، ويعود كل شيء إلى الموافقة. | После остановки ничего не выполняется автоматически, всё уходит на одобрение. | Wording is the `S2-A3a-T05` rule verbatim. |
| `atlasAuto.stop.on` | Acil durdurma açık | Emergency stop is on | الإيقاف الطارئ مفعّل | Аварийная остановка включена | Persistent banner while stopped; keep it visible on every panel tab, not only the feed. |
| `atlasAuto.stop.off` | Acil durdurma kapatıldı, otomatik işlem yeniden açık | Emergency stop released, automatic work is on again | أُوقف الإيقاف الطارئ، وعاد العمل التلقائي | Аварийная остановка снята, автоматика снова работает | Toast on release. Names both states so the owner is not left guessing. |
| `atlasAuto.policy.title` | Owner politikası | Owner policy | سياسة المالك | Политика владельца | Settings panel title. |
| `atlasAuto.policy.priceLimit` | İşlem başına en büyük fiyat / marj değişimi: {x}% | Largest price / margin change per action: {x}% | أكبر تغيير للسعر أو الهامش لكل إجراء: {x}% | Максимальное изменение цены или наценки: {x}% | Limit 1 of §2 K3. |
| `atlasAuto.policy.dailyLimit` | Günlük en fazla {count} otomatik işlem | At most {count} automatic actions per day | بحد أقصى {count} إجراء تلقائي يوميًا | Не более {count} автоматических действий в день | Limit 2. |
| `atlasAuto.policy.contractOnly` | Yalnız geçerli kontrat döneminde | Only within the valid contract period | فقط خلال فترة العقد السارية | Только в период действующего контракта | Limit 3; a checkbox, so the label is a scope statement. |
| `atlasAuto.policy.unsaved` | Sınır tanımsız: bu tür işlemler onaya düşer. | No limit set: these actions go to approval. | لا يوجد حد محدد: تذهب هذه الإجراءات إلى الموافقة. | Лимит не задан: такие действия уходят на одобрение. | The fail-closed line the spec requires ("sınır tanımsızken onaya düşer"). |

## 8. Table F — empty and error states (`S2-A3a-T07`)

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasAuto.err.aiOff` | AI kapalı: otomatik işlem uygulanmaz. | AI is off: no automatic action runs. | الذكاء الاصطناعي متوقف: لا يُنفَّذ أي إجراء تلقائي. | ИИ выключен: автоматические действия не выполняются. | The rule, not a generic failure. Reuse tone from `ai.assistant.disabled`. |
| `atlasAuto.err.quota` | Günlük AI kotası dolu: otomatik işlem uygulanmaz. | Daily AI quota is full: no automatic action runs. | حصة الذكاء الاصطناعي اليومية ممتلئة: لا يُنفَّذ أي إجراء تلقائي. | Дневная квота ИИ исчерпана: автоматические действия не выполняются. | Quota sits in `server/ai/budget.ts` (70/90/100 alerts). |
| `atlasAuto.err.provider` | AI sağlayıcısı hata verdi: otomatik işlem uygulanmaz. | The AI provider failed: no automatic action runs. | فشل مزوّد الذكاء الاصطناعي: لا يُنفَّذ أي إجراء تلقائي. | Ошибка провайдера ИИ: автоматические действия не выполняются. | Do not reuse `ai.assistant.providerError` (chat wording); the feed needs the "nothing ran" half. |
| `atlasAuto.err.load` | ATLAS kaydı yüklenemedi. Tekrar deneyin. | The ATLAS log could not be loaded. Try again. | تعذر تحميل سجل ATLAS. أعد المحاولة. | Не удалось загрузить журнал ATLAS. Повторите. | Load failure only; distinct from `atlasAuto.feed.empty`. |
| `atlasAuto.err.retry` | Tekrar dene | Try again | إعادة المحاولة | Повторить | Retry button for the row above. |

## 9. Reuse — do not create a second key for these

Values below are the EN values at `a924b722`; all four languages already carry them.

| Existing key | EN value | Where it is reused |
| --- | --- | --- |
| `ai.state.on` / `ai.state.off` | On / Off | The autonomy toggle of the policy panel. |
| `ai.pending` | Pending approvals | Count badge on the "waits for owner" block. |
| `ai.close` | Close | Feed drawer and confirm dialogs. |
| `ai.agentDisabled` | This agent is disabled. | Shown when ATLAS is disabled in AI Center. |
| `ai.enableAgent` / `ai.disableAgent` | Enable / Disable | Policy panel header actions. |
| `dmc.approvals.approve` / `.reject` | Approve / Reject | The two buttons on a "waits for owner" row. |
| `ai.assistant.notConfigured` | AI not configured | Only when no model key exists at all; the feed's own rule text is `atlasAuto.err.aiOff`. |
| `booking.status.pending` / `.approved` | Pending / Approved | Status column when the feed row is about a booking. |
| `columns.date` / `columns.status` / `columns.total` | Date / Status / Total | Feed table headers; no new `atlasAuto.columns.*` family. |

Placeholder-free brand tokens (`K1`, `K2`, `K3`, `ATLAS`, `SPO`) stay Latin in all four languages; that is the
same exception the AR/RU rules already allow for `B2B`, `DMC` and `VIP`.

## 10. Counts and how to verify this table

- **56 new keys** in tables A-F: feed shell 9 (§3), class chips 5 + action sentences 13 = 18 (§4),
  waits-for-owner 7 (§5), undo 7 (§6), emergency stop 5 + policy limits 5 = 10 (§7), errors 5 (§8).
  Counted from the tables with a row parser, not by eye.
- **15 existing keys reused** (§9) instead of a second family: `ai.state.on/off`, `ai.pending`, `ai.close`,
  `ai.agentDisabled`, `ai.enableAgent`, `ai.disableAgent`, `dmc.approvals.approve/reject`,
  `ai.assistant.notConfigured`, `booking.status.pending/approved`, `columns.date/status/total`.
- Dictionary after the whole family lands: **323 -> 379 keys per language** (en = tr = ar = ru).
- Verification recipe used here, repeat it after any edit:
  1. `grep -c '"atlasAuto\.' web/i18n.js` = 0 at `a924b722`, so nothing collides.
  2. every key in §9 is present in all four blocks (import the module, compare key sets).
  3. AR cells contain Arabic script, RU cells Cyrillic script - the only exceptions are the brand-token rows.
  4. `t()` has no interpolation helper (`web/i18n.js:1292`), so each key that carries `{x}` needs its caller
     to substitute, or a future `fmt(key, vars)`.

## 11. Test-ID map (what a reviewer can check today)

| Test ID (`a485410` line 81) | Strings this doc must supply | Status at base |
| --- | --- | --- |
| `S2-A3a-T01` finding | `atlasAuto.feed.empty`, `atlasAuto.feed.emptyHint`, `atlasAuto.err.load` | keys proposed here |
| `S2-A3a-T02` K1/K2 applied without asking | `atlasAuto.class.K1`, `.K2`, `atlasAuto.act.stopSaleOn/Off`, `.allotment`, `.release`, `atlasAuto.feed.auto` | keys proposed here |
| `S2-A3a-T03` K3 inside/outside the limit | `atlasAuto.policy.priceLimit/dailyLimit/contractOnly/unsaved`, `atlasAuto.act.spo/promo/earlyBooking/ratePlan/margin` | keys proposed here |
| `S2-A3a-T04` credit/money/ledger/loss always ask | `atlasAuto.owner.title/credit/money/ledger/loss/fixed/prepared` | keys proposed here |
| `S2-A3a-T05` emergency stop | `atlasAuto.stop.button/confirmTitle/confirmBody/on/off` | keys proposed here |
| `S2-A3a-T06` undo restores, reservations kept | `atlasAuto.undo.button/confirmTitle/confirmBody/confirm/done/blocked` | keys proposed here |
| `S2-A3a-T07` AI off / quota full | `atlasAuto.err.aiOff/quota/provider` | keys proposed here |

No ID-tagged test exists for any of these on base: the whole A3a surface is a spec clause plus the schema work
in #1120 and the cases in #1134. That is why this doc is the input to #1127 (UI) rather than a test review.

## 12. Server error codes from the autonomy routes (added 2026-11-27, task #1177 review)

Base moved `a924b722` -> `74a76a39`; the dictionary is now **366 keys per language** (measured with a
real import), so the tables above stay valid but the count line in the header is historical.
`docs/analysis/ATLAS_AUTO_I18N.md` is still the single deliverable for this surface: #1177 asked for
the same file on the same branch, so it was folded here instead of opening a second PR.

The undo/policy routes in PR #1172 (`server/ai/center-routes.ts` @ `feature/atlas-auto-1`) answer with
`{ error: "<CODE>" }`. Table F covers AI-off, quota, provider and load, but not these: the UI has to
show the route's own code when it comes back from `POST /api/ai/atlas/emergency-stop`,
`PUT /api/ai/atlas/policies/:class` and `POST /api/ai/atlas/undo/:id`.

| key | EN | TR | AR | RU | route source |
| --- | --- | --- | --- | --- | --- |
| `atlasAuto.route.NOT_OWNER` | Only the owner can do this. | Bunu yalnızca sahibi yapabilir. | المالك فقط يستطيع فعل ذلك. | Это может сделать только владелец. | `center-routes.ts:85` 403 |
| `atlasAuto.route.INVALID_INPUT` | Check the selected class and the values. | Seçilen sınıfı ve değerleri kontrol edin. | تحقق من الفئة والقيم المحددة. | Проверьте выбранный класс и значения. | `:108` 400 |
| `atlasAuto.route.INVALID_STATE` | That action is no longer available. | Bu işlem artık kullanılamıyor. | هذا الإجراء لم يعد متاحًا. | Это действие больше недоступно. | `:64`, `:129` 400 |
| `atlasAuto.route.POLICY_CLASS_NOT_AUTOMATIC` | That class can never run automatically. | Bu sınıf hiçbir zaman otomatik çalışamaz. | لا يمكن تشغيل هذه الفئة تلقائيًا أبدًا. | Этот класс никогда не выполняется автоматически. | `:117` 400 |
| `atlasAuto.route.NO_HANDLER_FOR_ACTION` | ATLAS cannot run this action. | ATLAS bu işlemi çalıştıramaz. | لا يستطيع ATLAS تنفيذ هذا الإجراء. | ATLAS не может выполнить это действие. | `approvals.ts:38` |
| `atlasAuto.route.POLICY_CANNOT_REJECT` | This policy does not allow a rejection. | Bu politika redde izin vermiyor. | هذه السياسة لا تسمح بالرفض. | Эта политика не допускает отклонения. | `approvals.ts:39` |

Rules for this block:

- One key per code, no generic "something went wrong" fallback in front of them: a refused undo the
  user understands beats a toast they cannot act on.
- `atlasAuto.route.INVALID_STATE` is also the answer when the undo row is `refused`, so the UI keeps
  `atlasAuto.undo.blocked` for the dependency case (409 with the dependent bookings) and uses this key
  only for a malformed or already-consumed state query.
- Do not translate the code itself. `NOT_OWNER` etc. stay Latin in every language; only the sentence
  changes.
- `POLICY_REQUIRES_SINGLE_APPROVAL` exists in `approvals.ts:30` but no autonomy route returns it, so it
  is out of scope for this screen (the approval queue owns that message).

Counts with this block: **62 keys** in the `atlasAuto.*` namespace (56 above + 6 here).
