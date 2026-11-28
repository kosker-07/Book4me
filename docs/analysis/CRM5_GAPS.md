# CRM5 gaps: survey language and a DMC reading its own hotel score

Base `claude/clever-thompson-awnwcc` @ `a39becf4`; CRM5 code is only on PR #671 (`feature/crm5-surveys`). The line numbers in G-A are the `26508617` head this doc was written at. G-B was re-checked against the current `d691750f` head on 2026-11-26 and is already implemented there (see the status line under its heading). Spec: S1.21 at `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:255`, CRM case IDs at `:283`.

## G-A: one survey template per audience, so the mail has one language

Current behaviour.

- `survey_templates` is keyed `UNIQUE (audience)` with `audience IN ('buyer','guest')` (`server/migrations/136_crm_surveys.sql:16-22`). There is no language column, so one row serves every recipient in every language.
- `render()` reads `SELECT subject, body FROM survey_templates WHERE audience = $1 AND active` (`server/crm/surveys.ts:20-25`). Only the audience is a filter.
- With no row the fallback is a hard-coded English pair (`server/crm/surveys.ts:15-18`), which is what a fresh DMC gets, since nothing seeds `survey_templates`.
- `enqueueMail` takes the seller DMC tenant and its verified mail settings, and the outbox has no language field (`server/crm/surveys.ts:113`).

The recipient language is knowable per audience, and differently:

- buyer: the booking agency's `agencies.document_language` (`server/app.ts:1004`).
- guest: no column exists. The bookings table has `guest_email` (`server/migrations/001_initial.sql:96`) and nothing else about the guest, so a guest survey can only use the seller DMC's language.

Option A1 - per-language templates. Widen the key to `UNIQUE (audience, lang)` with `lang IN ('tr','en','ar','ru')`, add `lang` to the invitation so the mail keeps the language it was planned with, and pick `agencies.document_language` for the buyer and the hotel owner's language for the guest, falling back to `'en'`.
Effect on isolation: none, the template row stays platform-wide while the language is read from the tenant that owns the booking. Effect on languages: 4 texts per audience, 8 rows to maintain, and a DMC with an active `tr` row can still receive `en` fallback text.

Option A2 - one template, translate at send time with the document dictionary. `render()` calls `server/documents-i18n.ts` and formats the subject/body per recipient.
Effect on isolation: none. Effect on languages: no new rows, but the DMC loses the freedom to word its own survey, and `documents-i18n.ts` today has 51/51/49/49 keys where every AR and RU value is the EN string, so A2 would mail English for two of the four languages until that file is translated.

Recommended: A1. It keeps the DMC's own wording, which is the point of `survey_templates`, and it makes the language an explicit stored fact instead of a render-time guess.
Tests that would pin it: `S1-188-03` (`tests/server/crm-surveys.integration.test.ts:329`) extended to assert the subject of two bookings with different `document_language`; new `S1-188-12` "one invitation keeps the language it was planned with after the agency switches language"; new `S1-188-13` "a guest invitation with no guest language uses the seller's language, never a fifth value".

## G-B: a DMC cannot read the score of a hotel it owns

**Status: implemented on PR #671 head `d691750f` (checked 2026-11-26). This finding is closed; the text below
describes the `26508617` behaviour that prompted it.**

The head now reads: platform-wide roles pass (`scores.ts:142`); `supplier`, `dmc` and `agency` kinds answer
403 `OPERATOR_ONLY` to every non-platform caller (`:143-144`); a caller without an `agencyId` gets 403 (`:145`);
and `kind = hotel` is resolved as `hotels.id = $1 AND owner_agency_id = <caller's tenant>` with 404 `SCORE_NOT_FOUND`
otherwise (`:146-148`). That is option B1 as recommended, with one difference worth recording: the lookup uses the
caller's own tenant and does **not** walk the sub-agency subtree, so a DMC reading a hotel owned by its sub-agency
still answers 404. Coverage also shipped with the change, so the tests proposed below are already written:
`S1-188-11` at `tests/server/crm-surveys.integration.test.ts:306` ("supplier, DMC and agency scores are
operator-only; a DMC reads only a hotel score it owns"), plus `CRM5-V1` (`:405`), `CRM5-V2` (`:419`, own hotel 200 /
foreign hotel 404), `CRM5-V3` (`:439`) and `CRM5-V4` (`:453`, sub-agency has no access). The only unasserted leg is
the sub-agency-owned hotel case noted above.

Historical behaviour at `26508617`.

- `assertCanRead` (`server/crm/scores.ts:137-143`): supplier -> 403 `OPERATOR_ONLY`; no `agencyId` -> 403; otherwise `if (kind !== "dmc" || subjectId !== tenant) throw 404 SCORE_NOT_FOUND`. So a `master_agency` session asking for `kind=hotel` always gets 404, including for a hotel whose `owner_agency_id` is that very DMC.
- `SUBJECT_KINDS` are `hotel`, `supplier`, `dmc`, `agency` (`server/crm/scores.ts:18`), and the fan-out writes a hotel event for every response (`tests/server/crm-surveys.integration.test.ts:194`), so the DMC's own hotel numbers exist in `crm_score_events` and are simply unreadable.
- The comment at `server/crm/scores.ts:6` states the intent: another DMC's data must answer 404 so its existence does not leak. That intent does not require hiding a DMC's own hotel.

Option B1 - extend the rule for `hotel`. Keep 404 as the answer whenever the row is outside the caller's scope, but resolve scope for `kind === "hotel"` as "the hotel's `owner_agency_id` equals the caller's tenant, or belongs to a sub-agency of that tenant" (the same subtree `tenant_of`/`tenantOf` already gives for the DMC subject).
Effect on isolation: unchanged for every other tenant, because the same 404 is returned; only the owning DMC gains read access. Effect on languages: none.

Option B2 - a separate own-portfolio endpoint, e.g. `GET /api/crm/scores/mine`. Leave `assertCanRead` untouched and add a route that lists the caller's hotels with their aggregates.
Effect on isolation: clean, one route with one scope rule. Effect on languages: none. Cost: a second read path and a second aggregate query to keep in step with `GET /api/crm/scores/:kind/:id`.

Recommended: B1. It fixes the rule where the rule is wrong, keeps one read path, and does not add a route whose numbers could drift from the existing one.
Tests that would pin it: `S1-188-11` (`tests/server/crm-surveys.integration.test.ts:306`) extended with a positive case for the DMC's own hotel; new `S1-188-14` "a DMC reading another DMC's hotel score still gets 404, and reading its sub-agency's hotel gets the aggregate".

## Not in scope

Retention and the survey response purge are #436/#808; the score thresholds in `crm_score_settings` (`136_crm_surveys.sql:70`) are already operator-settable.
