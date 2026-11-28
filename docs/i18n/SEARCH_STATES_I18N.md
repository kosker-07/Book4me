# SEARCH-STATES-I18N — §8 empty/error states and pre-login language labels, TR/EN/AR/RU

Task #1441. Docs-only string handle list, base `165858b8`, 2026-11-28. Spec source:
`docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` §8 *Hata davranışları* (lines 170-176) —
"no valid offer -> return not found"; "all suppliers silent -> state technical error / partial
result clearly". Search frame rules: §S1.24 of the panel spec (S1-210..215). Today's UI shows one
empty state for all of these and its text is a Turkish literal, as #726 (§4 row 7) recorded.

Key style follows the existing flat keys (`search.noResults`, `search.submit`, `hs.f.clear`,
`top.language`). Key names only were read from `web/i18n.js`; no behaviour is claimed here.

| key | TR | EN | AR | RU | where shown |
| --- | --- | --- | --- | --- | --- |
| search.empty.dates | Seçilen tarihler için uygun otel bulunamadı. | No hotels available for the selected dates. | لا توجد فنادق متاحة للتواريخ المحددة. | На выбранные даты отелей нет. | results area, after a search with no offer |
| search.empty.action.dates | Tarihleri değiştir | Change dates | تغيير التواريخ | Изменить даты | action button under the dates message |
| search.empty.filters | Filtreler tüm sonuçları eledi. | Your filters removed every result. | أزالت الفلاتر كل النتائج. | Фильтры отсортировали все предложения. | results area, when offers existed before filtering |
| search.empty.action.filters | Filtreleri temizle | Clear filters | مسح الفلاتر | Сбросить фильтры | action button; may reuse `hs.f.clear` |
| search.error.partial | Bazı sağlayıcılar yanıt vermedi; sonuçlar eksik olabilir. | Some suppliers did not answer; results may be incomplete. | لم تُجب بعض الموردين، وقد تكون النتائج غير مكتملة. | Часть поставщиков не ответила, результаты могут быть неполными. | banner above results |
| search.status.partialCount | {n} / {total} sağlayıcı yanıt verdi | {n} of {total} suppliers answered | أجاب {n} من أصل {total} موردين | Ответили {n} из {total} поставщиков | detail line of the same banner |
| search.error.timeout | Sağlayıcılara ulaşılamadı. Lütfen tekrar deneyin. | Suppliers could not be reached. Please try again. | تعذر الوصول إلى الموردين. يرجى المحاولة مرة أخرى. | Не удалось связаться с поставщиками. Повторите попытку. | results area, when every supplier fails |
| search.action.retry | Tekrar ara | Search again | ابحث مرة أخرى | Искать снова | action button under the timeout message |
| lang.switch | Dil | Language | اللغة | Язык | pre-login header, next to the four buttons |
| lang.aria.select | Dil seç | Choose language | اختر اللغة | Выберите язык | `aria-label` of the language switch |
| lang.name.tr | Türkçe | Türkçe | Türkçe | Türkçe | language button, native name (same in all four) |
| lang.name.en | English | English | English | English | language button, native name |
| lang.name.ar | العربية | العربية | العربية | العربية | language button, native name |
| lang.name.ru | Русский | Русский | Русский | Русский | language button, native name |

## Notes for the implementer

1. `t()` is a flat map read with no interpolation (`web/i18n.js`), so `{n}` / `{total}` in
   `search.status.partialCount` need a small `fmt(key, vars)` helper or an inline replace.
2. `search.status.partialCount` starts with a number by design; keep `{n}` out of the first
   position in AR so the RTL line does not begin with a Latin digit run.
3. `lang.name.*` are native names; they are identical in all four columns on purpose (brand/native
   exception, same class as `VIP`), so a reviewer should not read them as untranslated rows.
4. Pre-login use: the switch sits outside `#app` while the four buttons are hidden (`#1435`), so
   `top.language` (already translated) can label the row; only the aria-label and the switch caption
   need the new keys.
5. Error text for supplier failures must not go through `web/service.js` `errText` (Turkish
   catalogue, `#1034` F3); it comes from these keys.
6. No key here replaces `search.noResults`; that key stays for the legacy single-state panel and is
   superseded only when the three states ship.
