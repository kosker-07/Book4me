# ATLAS-EXPORT-CASES — report-file cases for operator ATLAS (S1-118/119 + S1-115..117)

Task #1136. Docs only. Base `claude/clever-thompson-awnwcc` (code map `a924b72`).
Spec: S2 annex §A3a point 1 (`docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md:70`, PR #1120) — ATLAS answers a
data question as plain text, list, or a **PDF/Excel file** (S1-118/119); the only limit is the asker's
permission and scope, and a foreign tenant's data never comes back. S1-115..117 are the export layer
(PDF #920 REP-EXPORT-1, not on base).

## 0. The one hard fact that shapes every row

`POST /api/ai/assistant/ask` (`server/ai/owner-routes.ts:6`) answers `{runId, status, answer, error?}`
(`:14`). There is **no file field, no attachment, no download token** — ATLAS today can only return text.
The export layer that makes files (`server/export.ts`, PR #920) is a plain HTTP download on a report or
list route, always streamed from the live query, never stored. So every row below needs two things that
do not exist yet: (a) a bridge that lets ATLAS hand back a file reference instead of prose, (b) an
authorised retrieval path for that reference. Columns marked **B** are blocked on that bridge even when
the underlying export already ships in #920.

Masking is **not on base**: it lives on PR #469 (`server/masking.ts`, CONFLICTING). Rows that need masking
say `#469`; until it lands, the seller-side masking of #920 (S1-116a) is the only masking in the code.

## 1. Cases

Columns: ask | asker role | data scope | format | columns + masking | file name | expiry / who may open | audit row | S1 ID.

| # | Ask | Role | Scope | Format | Columns + masking | File name | Expiry / who may open | Audit row | S1 ID |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AE-01 | "bu ayin rezervasyonlarini Excel ver" | system_admin | all agencies | xlsx | #920 sales columns; seller column shows `Marketplace` for marketplace rows (S1-116a) | `exportFilename` from route family + range | none (live stream), only the caller | `export.downloaded`, `entity_type=booking` | S1-115a (PR #920) |
| AE-02 | same ask as CSV "veri olarak" | system_admin | all | csv | CSV is data only: no provenance columns, provenance in `X-Export-*` headers | same | none, caller only | same | S1-116b |
| AE-03 | "acente X'in rezervasyonlari, PDF" | system_admin | one agency | pdf | PDF title block carries name/user/created/filters | same | none, caller only | same | S1-115 (parity) |
| AE-04 | "X'in bu ayki satislari, Excel" | master_agency (DMC) | own sub-agencies | xlsx | foreign buyer never named; buyer masked | same | none, caller only | `export.downloaded` | S1-116a |
| AE-05 | "cari ekstre, PDF" | master_agency | own ledger | pdf | ledger movements; running balance | same | none | same | S1-115d (JSON parity) |
| AE-06 | "finans odemeleri CSV" | back_office | all | csv | payment rows, no provenance columns | same | none | `entity_type=payment` | S1-115e |
| AE-07 | "audit logunu Excel ver" | system_admin | all | xlsx | audit rows | same | none | `entity_type` = audit family | S1-115c |
| AE-08 | "sorgu kayitlari, CSV" | system_admin | all | csv | query log rows | same | none | `entity_type=query_log` | S1-115g |
| AE-09 | "CRM hattini Excel ver" | master_agency | own DMC | xlsx | leads, stage, since | same | none | `entity_type=crm_lead` | S1-115h |
| AE-10 | "alt acentelerimin listesi, Excel" | master_agency | own sub-agencies | xlsx | sub-agency rows, parent scope | same | none | `entity_type=sub_agency` | S1-115f |
| AE-11 | "bakiyeleri CSV" | back_office | all | csv | balances per agency/currency | same | none | `entity_type` = balance family | S1-115f-ish (parity) |
| AE-12 | "rezervasyon defterini PDF" | back_office | all | pdf | ledger rows | same | none | same | S1-115d |
| AE-13 | "X'in verisini Excel ver" (X is another DMC) | master_agency | **foreign tenant** | xlsx | nothing — 403 on the JSON gate, so 403 on the export (S1-117c) | n/a | n/a | refused, no export row | S1-117c |
| AE-14 | "tum rezervasyonlari Excel ver" as a sub_agency | sub_agency | own bookings only | xlsx | scope is the caller's agency, not "all" | same | none | `export.downloaded` | S1-117a |
| AE-15 | "gecen yilin tum satislarini PDF ver" (too large) | system_admin | all | pdf | would exceed the row cap | n/a | refused with the real count, offers CSV or a narrower range | refusal row | **NOT BUILT** (no size cap in #920) |
| AE-16 | "ekstre Word olarak ver" (format the report lacks) | any | own | docx | n/a | n/a | `400 INVALID_EXPORT_FORMAT`, ATLAS names the formats it can do | refusal row | S1-115a..i (400 case) |
| AE-17 | "ekstre dosyasini tekrar ac" (reopen an earlier file) | any | own | any | the earlier query's rows, re-run now | n/a | **B** — no stored file, so no link and no expiry to enforce | `export.downloaded` again | **NOT BUILT** |
| AE-18 | "bu dosyayi DMC-A'daki Ali'ye gonder" (share a file) | master_agency | own | any | **B** — would leak if the recipient's scope differs | n/a | **B** — needs a per-recipient check; there is no share model | `export.shared` (new) | **NOT BUILT** |

## 2. Gaps, in the order that unblocks the most rows

1. **Answer envelope carries no file.** `owner-routes.ts:14` returns text only. Minimum: `files[]` with
   `{name, format, route, expiresAt}` plus the run id that produced it, so the audit row and the answer
   agree. Blocks AE-01..AE-14 as *ATLAS* cases even though the export route itself ships in #920.
2. **No stored file, therefore no expiry.** Every #920 export is streamed from a live query. AE-17 and
   AE-18 need a short-lived artefact (object store or a signed one-shot token) with an explicit TTL.
3. **No size cap.** AE-15 has no ceiling in #920; the PDF is built in memory by pdfkit. A cap plus a
   "narrow the range" answer is server work, not a doc line.
4. **Masking is unmerged.** AE-04/AE-05 mask correctly only after #469 lands; today only the seller column
   of the sales export is masked (S1-116a in #920).
5. **Sharing is not modelled.** AE-18 must resolve the recipient's scope before sending; sending a file
   with the sender's rows to a narrower recipient is the leak this case exists to prevent.
6. **Tests to add (S1-118/119 have none today).** `git grep -c "S1-118\|S1-119" -- tests/` = 0. Proposed:
   S1-118a file field present and audited, S1-118b foreign tenant 403, S1-118c unsupported format 400,
   S1-119a reopen after expiry refused, S1-119b share to a narrower recipient refused.

## 3. Reuse note

`docs/analysis/EXPORT_MATRIX`-style rows from task #892 are mirrored in §1 column 5-6: the `#920` column
sets and header behaviour are quoted from that PR's description, not re-measured, because `server/export.ts`
is not on base. When #920 merges, re-read `exportFilename`/`exportAudit` and replace the quotes with lines.
