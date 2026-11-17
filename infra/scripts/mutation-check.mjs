#!/usr/bin/env node
// Mutation check M1–M24: each mutation temporarily injects a known defect, runs `npm run test:server` and
// verifies that the expected tests turn red. The source file is restored after every mutation (also on
// Ctrl-C / crash) and `git diff --quiet` proves it is byte-identical to the committed version.
//
// Safety: tests TRUNCATE every table. This script therefore never uses an existing database: it creates a
// fresh, empty database on a LOCAL server (socket, localhost or 127.0.0.1 only), applies the migrations,
// runs everything there and drops it at the end.
//
//   ADMIN_URL=postgres://user@localhost:5432/postgres node infra/scripts/mutation-check.mjs [--only M1,M7] [--dry-run]
//
// --dry-run applies and restores every mutation without running tests (checks that each patch still
// matches the code exactly once). --unit-only needs no database: it runs only the unit test files and checks
// the mutations that a unit test must catch (M2, M3, M8, M10, M19); the others are reported as not verifiable. Exit code 0 only when every mutation was caught and all files restored.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const M = [
  { id: "M1", what: "İptal/ret stok iadesini kaldır", expect: ["11", "12"], edits: [["server/booking-transition.ts",
    "if (RELEASING.has(opts.to) && CONSUMES_INVENTORY.has(from)) await releaseInventory(client, opts.bookingId);", ""]] },
  { id: "M2", what: "En yüksek fiyatı kazandır", expect: ["13"], unit: ["winner: lowest normalized total"], edits: [["server/pricing.ts",
    "if (!cur || o.eurCents < cur.eurCents!", "if (!cur || o.eurCents > cur.eurCents!"]] },
  { id: "M3", what: "Kur yoksa 1 kabul et", expect: ["15b"], unit: ["winner: an offer without an exchange rate"], edits: [["server/pricing.ts",
    "const rate = c.currency === \"EUR\" ? 1 : eurPerUnit.get(c.currency);", "const rate = c.currency === \"EUR\" ? 1 : (eurPerUnit.get(c.currency) ?? 1);"]] },
  { id: "M4", what: "Ana acente iptal engelini kaldır", expect: ["08"], edits: [["server/app.ts",
    "if (nextStatus === \"cancelled\" && !isPlatformWide(req.auth!.role)) return res.status(403).json({ error: \"CANCEL_NOT_ALLOWED\" });", ""]] },
  { id: "M5", what: "Back Office'i platform rolünden çıkar", expect: ["09", "11", "12"], edits: [["server/http.ts",
    "role === \"system_admin\" || role === \"back_office\";", "role === \"system_admin\";"]] },
  { id: "M6", what: "Aramaya envanter UPDATE'i ekle", expect: ["01"], edits: [["server/app.ts",
    "    res.json({ results, pagination: { page, limit, total: filteredWinners.length, hasMore: start + limit < filteredWinners.length } });", "    await pool.query(\"UPDATE inventory_daily SET reserved = reserved + 1 WHERE reserved < allotment\");\n    res.json({ results, pagination: { page, limit, total: filteredWinners.length, hasMore: start + limit < filteredWinners.length } });"]] },
  { id: "M7", what: "Stok güncellemesi başarısızsa başka fiyat planına geç", expect: ["14"], edits: [
    ["server/app.ts", "    if (updated.rowCount !== 1) throw httpError(409, \"ALLOTMENT_UNAVAILABLE\");",
     "    if (updated.rowCount !== 1) {\n      const alt = await client.query(`UPDATE inventory_daily SET reserved = reserved + $3 WHERE id = (SELECT id FROM inventory_daily WHERE rate_plan_id <> $1 AND stay_date = $2::date AND allotment - reserved >= $3 ORDER BY price LIMIT 1) RETURNING id, price::text AS price`, [ratePlanId, date, rooms]);\n      if (alt.rowCount !== 1) throw httpError(409, \"ALLOTMENT_UNAVAILABLE\");\n      updated.rows[0] = alt.rows[0];\n    }"],
    ["server/app.ts", "  if (totalMinor !== expectedTotalMinor) throw httpError(409, \"PRICE_CHANGED\");", ""]] },
  { id: "M8", what: "Sorguya FOR UPDATE ekle", expect: ["static"], unit: ["no explicit row locks"], edits: [["server/app.ts",
    "      WHERE s.agency_id = $1 AND s.rate_plan_id = $2 AND s.active`,", "      WHERE s.agency_id = $1 AND s.rate_plan_id = $2 AND s.active FOR UPDATE OF s`,"]] },
  { id: "M9", what: "Alt acenteye onaylı rezervasyon iptali aç", expect: ["11b"], edits: [["server/app.ts",
    "bookingId, to: \"cancelled\", from: [\"draft\", \"awaiting_credit_approval\", \"pending\"], scopeSql: \"b.agency_id = $4\"",
    "bookingId, to: \"cancelled\", from: [\"draft\", \"awaiting_credit_approval\", \"pending\", \"approved\"], scopeSql: \"b.agency_id = $4\""]] },
  { id: "M10", what: "Telefon doğrulamasını kaldır", expect: ["17"], unit: ["validation: guest fields"], edits: [["server/validation.ts",
    "  if (typeof g.phone !== \"string\" || !PHONE_RE.test(g.phone.trim())) errors[\"guest.phone\"] = \"REQUIRED_VALID_PHONE\";", ""],
    ["server/validation.ts", "phone: g.phone.trim(),", "phone: String(g.phone ?? \"\").trim(),"]] },
  { id: "M11", what: "Draft sırasında stok düş", expect: ["B1", "B2"], edits: [["server/app.ts",
    "      if (!asDraft && !awaitingApproval) await reserveNights(", "      if (!awaitingApproval) await reserveNights("]] },
  { id: "M25", what: "Kredi onayı beklerken stok düş", expect: ["C1"], edits: [["server/app.ts",
    "      if (!asDraft && !awaitingApproval) await reserveNights(", "      if (!asDraft) await reserveNights("]] },
  { id: "M12", what: "Draft iptalinde stok iadesi yap", expect: ["B2"], edits: [["server/booking-transition.ts",
    "export const CONSUMES_INVENTORY = new Set([\"pending\", \"approved\"]);", "export const CONSUMES_INVENTORY = new Set([\"draft\", \"pending\", \"approved\"]);"]] },
  { id: "M13", what: "Onaysız rezervasyona voucher üret", expect: ["A2", "A3"], edits: [["server/app.ts",
    "  if (b.status !== \"approved\") throw httpError(409, \"VOUCHER_REQUIRES_APPROVED_BOOKING\", { status: b.status });", ""]] },
  { id: "M14", what: "Ana acenteye başka otel yönetimi aç", expect: ["C1"], edits: [["server/admin-routes.ts",
    "  if (!isPlatformWide(req.auth!.role) && row.owner_agency_id !== req.auth!.agencyId) throw httpError(404, \"NOT_FOUND\");", ""]] },
  { id: "M15", what: "Giriş kilidini kaldır", expect: ["D1"], edits: [["server/app.ts",
    "    if (loginThrottled({", "    if (false && loginThrottled({"]] },
  { id: "M16", what: "token_version kontrolünü kaldır", expect: ["D2"], edits: [["server/http.ts",
    "      || (user.agency_id && !user.agency_active) || user.token_version !== (claims.ver ?? 0)) {",
    "      || (user.agency_id && !user.agency_active)) {"]] },
  { id: "M17", what: "Yayın hedefi alt acente şartını kaldır", expect: ["C2"], edits: [["server/admin-routes.ts",
    "  if (!target || target.type !== \"sub\" || !target.active) throw httpError(400, \"TARGET_MUST_BE_ACTIVE_SUB_AGENCY\");",
    "  if (!target) throw httpError(400, \"TARGET_MUST_BE_ACTIVE_SUB_AGENCY\");"]] },
  { id: "M18", what: "Voucher otel adını konumla değiştir", expect: ["A2"], edits: [["server/app.ts",
    "bookingNo: b.booking_no, status: b.status, hotelName: b.hotel_name,", "bookingNo: b.booking_no, status: b.status, hotelName: b.hotel_location,"]] },
  { id: "M29", what: "DMC can read AI runs (operator gate removed)", expect: ["AP6"], edits: [["server/ai/center-routes.ts",
    '  if (req.auth?.role !== "system_admin" && req.auth?.role !== "back_office")',
    '  if (req.auth?.role === undefined)']] },
  { id: "M30", what: "seller DMC identity reaches the AI model", expect: ["AG11"], edits: [["server/ai/tools/platform.ts",
    "    b.total, b.currency, h.name AS hotel_name, r.name AS room_name, a.name AS agency_name`;",
    "    b.total, b.currency, h.name AS hotel_name, h.owner_agency_id, r.name AS room_name, a.name AS agency_name`;"]] },
  { id: "M42", what: "Document language validation removed (admin route)", expect: ["DL1"], edits: [["server/admin-routes.ts",
    '  if (b.documentLanguage !== undefined && !["en","tr","ar","ru"].includes(b.documentLanguage))',
    '  if (false && b.documentLanguage !== undefined && !["en","tr","ar","ru"].includes(b.documentLanguage))']] },
  { id: "M43", what: "Document language validation removed (DMC route)", expect: ["DL1"], edits: [["server/dmc-routes.ts",
    'if(hasLang&&!["en","tr","ar","ru"].includes(body.documentLanguage))throw httpError(400,"INVALID_DOCUMENT_LANGUAGE");',
    'if(false&&hasLang&&!["en","tr","ar","ru"].includes(body.documentLanguage))throw httpError(400,"INVALID_DOCUMENT_LANGUAGE");']] },
  { id: "M44", what: "docLang ignored in voucher (always en)", expect: ["DL2"], edits: [["server/voucher.ts",
    '    const lang = docLangOf(v.docLang);',
    '    const lang = "en";']] },
  { id: "M45", what: "docLang ignored in proforma (always en)", expect: ["DL3"], edits: [["server/proforma.ts",
    '    const lang = docLangOf(p.docLang);',
    '    const lang = "en";']] },
  { id: "M32", what: "transient AI provider error is never retried (mail lost)", expect: ["IN11:"], edits: [["server/ai/jobs.ts",
    "  if(isTransientAiError(error)&&attempts<MAX_AI_JOB_ATTEMPTS){", "  if(false&&attempts<MAX_AI_JOB_ATTEMPTS){"]] },
  { id: "M31", what: "quote token readable", expect: ["quotes:"], unit: ["quotes: encrypted q3"], edits: [["server/quotes.ts",
    '  return `q3.${iv.toString("base64url")}.${encrypted.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}`;',
    '  return `q2.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.plain`;']] },
  // ---- nationality-based contract pricing
  { id: "M19", what: "Uyruk hariç tutma kuralını yok say", expect: ["N04"], unit: ["eligibility: exclusion first"], edits: [["server/eligibility.ts",
    "  const excluded = rules.filter(r => r.type === \"exclude\" && appliesTo(r, nationality));", "  const excluded: NationalityRule[] = [];"]] },
  { id: "M20", what: "Uygun olmayan kontrat aramada yarışsın (başka pazarın fiyatına düşüş)", expect: ["N05"], edits: [["server/app.ts",
    "        return e.eligible;   // ineligible contracts never compete and are never shown", "        return true;"]] },
  { id: "M21", what: "Rezervasyonda uyruk uygunluğunu yeniden kontrol etme", expect: ["N09", "N16"], edits: [["server/app.ts",
    "  if (!e.eligible) throw httpError(409, \"NATIONALITY_NOT_ELIGIBLE\", { nationalities: e.matches.filter(m => !m.eligible).map(m => m.nationality) });", ""]] },
  { id: "M22", what: "Proforma güncel kurla yeniden çevirsin", expect: ["N17"], edits: [["server/app.ts",
    "            payment_currency, payment_amount::text AS payment_amount, payment_eur_per_unit::text AS payment_eur_per_unit",
    "            payment_currency, round(total * coalesce((SELECT f.eur_per_unit FROM fx_rates f WHERE f.currency = contract_currency), 1) / payment_eur_per_unit, 2)::text AS payment_amount, payment_eur_per_unit::text AS payment_eur_per_unit"]] },
  { id: "M23", what: "Rezervasyonda kontrat para birimi kur değişimini kontrol etme", expect: ["N12"], edits: [["server/app.ts",
    "  if (!contract || contract.historyId !== fxRateId) throw httpError(409, \"PRICE_CHANGED\", { reason: \"FX_RATE_CHANGED\" });", ""]] },
  { id: "M40", what: "Remove DMC subagency ownership predicate", expect: ["J16"], edits: [["server/dmc-routes.ts",
    "SELECT id,name,active,parent_agency_id,can_load_products,credit_limit_eur::text AS credit_limit_eur FROM agencies WHERE id=$1 AND type='sub' AND parent_agency_id=$2", "SELECT id,name,active,parent_agency_id,can_load_products,credit_limit_eur::text AS credit_limit_eur FROM agencies WHERE id=$1 AND type='sub' AND ($2::uuid IS NOT NULL)"]] },
  { id: "M24", what: "Rezervasyonda ödeme para birimi kur değişimini kontrol etme", expect: ["N12"], edits: [["server/app.ts",
    "  if (!payment || payment.historyId !== paymentFxRateId) throw httpError(409, \"PRICE_CHANGED\", { reason: \"FX_RATE_CHANGED\" });", ""]] },
  { id: "M26", what: "Otel silme korumasını kaldır (boş olmayan otel silinir)", expect: ["T13"], edits: [["server/admin-routes.ts",
    "          AND h.status IN ('draft','inactive')\n          AND NOT EXISTS (SELECT 1 FROM hotel_contracts hc WHERE hc.hotel_id = h.id)\n          AND NOT EXISTS (SELECT 1 FROM inventory_daily i\n                            JOIN rate_plans rp ON rp.id = i.rate_plan_id\n                            JOIN rooms r ON r.id = rp.room_id\n                           WHERE r.hotel_id = h.id)\n          AND NOT EXISTS (SELECT 1 FROM agency_hotel_sales s WHERE s.hotel_id = h.id)\n          AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.hotel_id = h.id)",
    "          AND h.status IN ('draft','inactive')"]] },
  { id: "M27", what: "extra_range toplam gün sınırını kaldır", expect: ["T05b"], edits: [["server/admin-routes.ts",
    "  if (totalDays > 400) throw httpError(400, \"DATE_RANGE_TOO_LONG\", { days: totalDays, max: 400 });", ""]] }
];

M.push({ id: "M51", what: "F1 contract scope intersection dropped", expect: ["F1"], edits: [["server/permissions.ts",
  "  const inContract = i.contractServices.includes(module);",
  "  const inContract = true;"]] });

M.push({ id: "M52", what: "F2 package module matrix ignored by the resolver", expect: ["F2"], edits: [["server/permissions.ts",
  "  return r.in_contract && r.package_enabled && roleAllows && toggleEnabled;",
  "  return r.in_contract && roleAllows && toggleEnabled;"]] });
M.push({ id: "M57", what: "F1 user grant widens the role template (S1.6 boundary)", expect: ["F1"], edits: [["server/permissions.ts",
  "  const roleAllows = inRole;",
  "  const roleAllows = i.userPermission === true ? true : inRole;"],
  ["server/permissions.ts",
  "  const roleAllows = r.role_allows;",
  "  const roleAllows = userPermission === true ? true : r.role_allows;"]] });

M.push({ id: "M53", what: "F3 canLoadProducts ignored when patching an alt acente", expect: ["F3"], edits: [["server/dmc-routes.ts",
  "can_load_products=CASE WHEN $6::boolean IS NULL THEN can_load_products ELSE $6 END,",
  ""]] });

M.push({ id: "M36", what: "Browser idle expiry not enforced", expect: ["SI4"], edits: [["server/security.ts",
  "const exp = claims.max === undefined ? nowSec + TOKEN_TTL_SECONDS : Math.min(nowSec + IDLE_TTL_SECONDS, claims.max);",
  "const exp = claims.max === undefined ? nowSec + TOKEN_TTL_SECONDS : claims.max;"]] });

M.push({ id: "M50", what: "F4 privileged login bypasses TOTP", expect: ["F4"], edits: [["server/app.ts",
  'if (process.env.TOTP_ENFORCE === "true" && ["system_admin","back_office","master_agency"].includes(user.role)) {',
  'if (false) {']] });
M.push({ id: "M56", what: "TOTP-gated login audited as a completed login", expect: ["F4"], edits: [["server/app.ts",
  'await audit(pool, user.id, user.agency_id, "auth.password_verified", "user", user.id);',
  'await audit(pool, user.id, user.agency_id, "auth.login", "user", user.id);']] });
M.push({ id: "M58", what: "Recovery code consume is not atomic (check-then-write)", expect: ["F4"], tests: ["tests/server/f4-totp.integration.test.ts"], edits: [["server/totp-routes.ts",
  "    WHERE u.id=$1 AND u.totp_recovery_hashes @> to_jsonb($2::text)\n    RETURNING u.id`,[u.id,digest])).rowCount===1;",
  "    WHERE u.id=$1 AND (u.totp_recovery_hashes @> to_jsonb($2::text) OR TRUE)\n    RETURNING u.id`,[u.id,digest])).rowCount===1;"]] });
M.push({ id: "M47", what: "J16c tenant hotel ownership bypass", expect: ["J16"], edits: [["server/admin-routes.ts",
  'if (!isPlatformWide(req.auth!.role) && row.owner_agency_id !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");',
  'if (false && !isPlatformWide(req.auth!.role) && row.owner_agency_id !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");']] });

M.push({ id: "M46", what: "Booking detail ownership predicate removed", expect: ["J16"], edits: [["server/app.ts",
  "    const detail = await bookingDetail(uuidParam(req, \"BOOKING_NOT_FOUND\"), \"b.agency_id = $2\", [req.auth!.agencyId]);",
  "    const detail = await bookingDetail(uuidParam(req, \"BOOKING_NOT_FOUND\"), \"TRUE\", []);"]] });
M.push({ id: "M55", what: "Force-password-change guard also blocks sign-out", expect: ["F5-logout"], edits: [["server/http.ts",
  ' && req.path!=="/api/auth/logout"',
  '']] });

M.push({ id: "M48", what: "F5 foreign DMC reset bypasses tenant check", expect: ["F5"], edits: [["server/password-reset-routes.ts",
  'AND (u.agency_id=$2 OR (a.type=\'sub\' AND a.parent_agency_id=$2))',
  'AND (u.agency_id IS NOT NULL)']] });
M.push({ id: "M49", what: "F6 DMC audit scope bypass", expect: ["F6"], edits: [["server/audit-read-routes.ts",
  "actor.role IN ('master_agency','sub_agency') AND (actor.agency_id=$1::uuid OR (own.type='sub' AND own.parent_agency_id=$1::uuid)) AND l.agency_id=actor.agency_id",
  "TRUE"]] });

M.push({ id: "M37", what: "Location filtering after pagination hides matching hotel", expect: ["J13 pagination filters location before slicing and validates bounds"], edits: [["server/app.ts",
  "const results = filteredWinners.slice(start, start + limit).map(w => {",
  "const results = winners.slice(start, start + limit).filter(w => !locationQuery || (byRatePlan.get(w.ratePlanId)!.hotel_name + ' ' + byRatePlan.get(w.ratePlanId)!.location).toLocaleLowerCase('tr').includes(locationQuery)).map(w => {"]] });

M.push({ id: "M38", what: "FX cache invalidation disabled", expect: ["J13 FX cache invalidates after rate update"], edits: [["server/fx.ts",
  "export function invalidateFreshRatesCache(): void { cachedRates = null; inflightRates = null; }",
  "export function invalidateFreshRatesCache(): void { /* stale cache */ }"]] });

M.push({ id: "M54", what: "J24 proforma issued with incomplete issuer data", expect: ["J24-2", "J24-6"], tests: ["tests/server/j24-proforma-issuer.integration.test.ts"], edits: [["server/app.ts",
  '  if (missing.length) throw httpError(409, "PROFORMA_ISSUER_INCOMPLETE", { missing });', ""]] });
M.push({ id: "M34", what: "Owner notification failure aborts approval", expect: ["OW5"], edits: [["server/ai/store.ts",
    '      } catch (error) {\n        console.error("owner notification failed after approval creation", error);\n      }',
    '      } catch (error) {\n        throw error;\n      }']] });
M.push({ id: "M35", what: "Owner digest uses hardcoded AI Center fallback", expect: ["OW6"], edits: [["server/ai/owner-notify.ts",
    'const centerUrl=process.env.AI_CENTER_URL?.trim();',
    'const centerUrl=process.env.AI_CENTER_URL?.trim()||"https://aget.bed4book.com";']] });

M.push({ id: "M59", what: "Expose support operator in a DMC write response", expect: ["S1-063-3"], edits: [["server/dmc-routes.ts",
  'import { authenticateSupport } from "./support-mode";',
  'import { authenticateSupport } from "./support-mode";\nimport { currentContext } from "./context";'], ["server/dmc-routes.ts",
  " res.json(result);",
  ' res.json(currentContext()?.supportTenantId ? { ...result, operatorId: req.auth!.sub } : result);']] });

M.push({ id: "M60", what: "O1 onboarding gate removed: a closed DMC panel is reachable", expect: ["S1-040"], tests: ["tests/server/dmc-onboarding.integration.test.ts"], edits: [["server/http.ts",
    '    if (session.onboardingPanelClosed && req.auth!.agencyId && req.auth!.role !== "system_admin"\n        && !req.path.startsWith("/api/operator/") && req.path !== "/api/auth/change-password" && req.path !== "/api/auth/logout")\n      return res.status(403).json({ error: "DMC_PANEL_CLOSED" });',
    '    /* gate removed */']] });

M.push({ id: "M61", what: "Oversell kill-check removed: allotment guard accepts any remaining stock", expect: ["D1"],
  tests: ["tests/server/cross-dmc-concurrency.integration.test.ts"], edits: [["server/app.ts",
  "        WHERE rate_plan_id = $1 AND stay_date = $2::date AND allotment - reserved >= $3",
  "        WHERE rate_plan_id = $1 AND stay_date = $2::date AND allotment - reserved >= 0"]] });

M.push({ id: "M62", what: "Drop agent id format guard (raw path parameter reaches the update)", expect: ["AP8"], tests: ["tests/server/ai-center.integration.test.ts"], edits: [["server/ai/center-routes.ts",
  '  if (!AGENT_ID_RE.test(String(req.params.id))) return res.status(400).json({ error: "INVALID_INPUT" });',
  '  /* guard removed */']] });
M.push({ id: "M64", what: "S1-113 intervention gate bypassed for one action (takeover)", expect: ["S1-113a"],
  tests: ["tests/server/booking-intervention.integration.test.ts"], edits: [["server/permissions.ts",
  "  return i.grants[i.action] === true;",
  "  return i.action === \"takeover\" || i.grants[i.action] === true;"]] });

M.push({ id: "M65", what: "Scope subset check dropped: a contract may name services outside the four the spec allows", expect: ["S1-041b"], tests: ["tests/server/dmc-contract.integration.test.ts"], edits: [["server/onboarding-routes.ts",
  '  else if (services.some((s: string) => !(SERVICES as readonly string[]).includes(s))) fields.services = "UNKNOWN_SERVICE";',
  '  /* scope subset check removed */']] });
M.push({ id: "M68", what: "S1.11 search tenant scope dropped: every tenant searches the whole platform", expect: ["S1-110a", "S1-110b"],
  tests: ["tests/server/global-search.integration.test.ts"], edits: [["server/workspace-routes.ts",
  '  if (isPlatformWide(req.auth!.role)) return { sql: "true", params: [] as unknown[] };',
  '  return { sql: "true", params: [] as unknown[] };']] });
M.push({ id: "M74", what: "S1.11 master agency scope no longer includes its sub-agencies", expect: ["S1-110a"],
  tests: ["tests/server/global-search.integration.test.ts"], edits: [["server/workspace-routes.ts",
  '    return { sql: "(b.agency_id = $3 OR a.parent_agency_id = $3)", params: [req.auth!.agencyId] as unknown[] };',
  '    return { sql: "b.agency_id = $3", params: [req.auth!.agencyId] as unknown[] };']] });
M.push({ id: "M75", what: "S1.11 minimum query length guard dropped (blank search allowed)", expect: ["S1-110c"],
  tests: ["tests/server/global-search.integration.test.ts"], edits: [["server/workspace-routes.ts",
  '    if (q.length < MIN_QUERY) throw httpError(400, "SEARCH_QUERY_TOO_SHORT");',
  '    /* length guard removed */']] });
M.push({ id: "M76", what: "S1.11 result cap dropped: limit from the client is used unchecked", expect: ["S1-110c"],
  tests: ["tests/server/global-search.integration.test.ts"], edits: [["server/workspace-routes.ts",
  "Math.min(Math.floor(requested), MAX_LIMIT)", "Math.floor(requested)"]] });

M.push({ id: "M69", what: "Default DMC payment date off by one day (check-out +13 instead of +14)", expect: ["S1-102a"], tests: ["tests/server/payment-schedule.test.ts"], edits: [["server/payment-schedule.ts",
  "  const base = parseCheckOut(checkOut) + 14 * DAY_MS;",
  "  const base = parseCheckOut(checkOut) + 13 * DAY_MS;"]] });
// CI POLICY v1: explicit test-file ownership. New mutations without a declaration fail closed.
// Selection-only: which test files a change must touch to pull a mutation into a PR run.
// Over-inclusion costs shard time; under-inclusion silently loses an anchor.
const TEST_FILES = {
  M29:["tests/server/ai-center.integration.test.ts"],M30:["tests/server/agent-platform.test.ts"],
  M50:["tests/server/f4-totp.integration.test.ts"],M56:["tests/server/f4-totp.integration.test.ts"],
  M1:["tests/server/booking.integration.test.ts"],M2:["tests/server/booking.integration.test.ts","tests/server/rules.test.ts"],
  M3:["tests/server/booking.integration.test.ts","tests/server/rules.test.ts"],M4:["tests/server/booking.integration.test.ts"],
  M5:["tests/server/booking.integration.test.ts"],M6:["tests/server/booking.integration.test.ts"],
  M7:["tests/server/booking.integration.test.ts"],M8:["tests/server/rules.test.ts"],
  M9:["tests/server/booking.integration.test.ts"],M10:["tests/server/booking.integration.test.ts","tests/server/rules.test.ts"],
  M11:["tests/server/booking.integration.test.ts","tests/server/v1-flows.integration.test.ts"],M12:["tests/server/booking.integration.test.ts","tests/server/v1-flows.integration.test.ts"],
  M13:["tests/server/audit-coverage.integration.test.ts","tests/server/booking.integration.test.ts","tests/server/v1-flows.integration.test.ts"],M14:["tests/server/booking.integration.test.ts","tests/server/dmc-credit.integration.test.ts","tests/server/v1-flows.integration.test.ts"],
  M15:["tests/server/distribution-rules.integration.test.ts","tests/server/dmc-isolation.integration.test.ts","tests/server/security.test.ts","tests/server/v1-flows.integration.test.ts"],M16:["tests/server/distribution-rules.integration.test.ts","tests/server/dmc-markup.integration.test.ts","tests/server/security.test.ts","tests/server/v1-flows.integration.test.ts"],
  M17:["tests/server/booking.integration.test.ts","tests/server/dmc-credit.integration.test.ts","tests/server/v1-flows.integration.test.ts"],M18:["tests/server/audit-coverage.integration.test.ts","tests/server/booking.integration.test.ts","tests/server/v1-flows.integration.test.ts"],
  M19:["tests/server/nationality.integration.test.ts","tests/server/rules.test.ts"],M20:["tests/server/nationality.integration.test.ts"],
  M21:["tests/server/nationality.integration.test.ts"],M22:["tests/server/nationality.integration.test.ts"],
  M23:["tests/server/nationality.integration.test.ts"],M24:["tests/server/nationality.integration.test.ts"],
  M25:["tests/server/booking.integration.test.ts","tests/server/dmc-credit.integration.test.ts","tests/server/v1-flows.integration.test.ts"],M26:["tests/server/booking.integration.test.ts","tests/server/hotel-inventory-verification.integration.test.ts"],
  M27:["tests/server/booking.integration.test.ts","tests/server/hotel-inventory-verification.integration.test.ts"],M31:["tests/server/booking.integration.test.ts","tests/server/rules.test.ts"],
  M32:["tests/server/ai-inbound.integration.test.ts","tests/server/booking.integration.test.ts"],M34:["tests/server/ai-owner.integration.test.ts","tests/server/booking.integration.test.ts"],
  M35:["tests/server/ai-owner.integration.test.ts","tests/server/booking.integration.test.ts"],M36:["tests/server/security.test.ts","tests/server/session-idle.test.ts"],
  M37:["tests/server/booking.integration.test.ts"],M38:["tests/server/booking.integration.test.ts","tests/server/fx-cache.test.ts"],
  M40:["tests/server/booking.integration.test.ts","tests/server/tenant-404-admin-j16c.integration.test.ts"],M42:["tests/server/document-language.integration.test.ts"],
  M43:["tests/server/document-language.integration.test.ts"],M44:["tests/server/document-language.integration.test.ts"],
  M45:["tests/server/document-language.integration.test.ts"],M46:["tests/server/tenant-404-admin-j16c.integration.test.ts"],
  M47:["tests/server/tenant-404-admin-j16c.integration.test.ts"],M48:["tests/server/f5-password-reset.integration.test.ts","tests/server/finance-ledger.integration.test.ts"],
  M49:["tests/server/booking.integration.test.ts","tests/server/f6-audit.integration.test.ts"],M51:["tests/server/f1-permissions.test.ts","tests/server/f1-session-revocation.integration.test.ts","tests/server/finance-ledger.integration.test.ts","tests/server/phase1-api.integration.test.ts"],
  M52:["tests/server/f2-package-matrix.integration.test.ts","tests/server/finance-ledger.integration.test.ts","tests/server/phase1-api.integration.test.ts"],M53:["tests/server/booking.integration.test.ts","tests/server/f3-alt-acente.integration.test.ts","tests/server/finance-ledger.integration.test.ts"],
  M54:["tests/server/j24-proforma-issuer.integration.test.ts"],M55:["tests/server/f5-password-reset.integration.test.ts"],
  M57:["tests/server/f1-permissions.test.ts","tests/server/f1-session-revocation.integration.test.ts","tests/server/finance-ledger.integration.test.ts","tests/server/phase1-api.integration.test.ts"],
  M59:["tests/server/f7-support-mode.integration.test.ts"],
  M60:["tests/server/dmc-onboarding.integration.test.ts"],
  M62:["tests/server/ai-center.integration.test.ts"],
  M64:["tests/server/booking-intervention.integration.test.ts"],
  M65:["tests/server/dmc-contract.integration.test.ts"],
  M68:["tests/server/global-search.integration.test.ts"],
  M74:["tests/server/global-search.integration.test.ts"],M75:["tests/server/global-search.integration.test.ts"],
  M76:["tests/server/global-search.integration.test.ts"]
};
for (const m of M) {
  // Entries may declare tests: inline; the table is the legacy fallback only.
  m.tests = m.tests ?? TEST_FILES[m.id];
  if (!Array.isArray(m.tests) || m.tests.length === 0) throw Error(`COVERAGE GUARD: ${m.id} lacks tests: [...] — declare them inline or add to TEST_FILES`);
}
const duplicateIds = M.length - new Set(M.map(m => m.id)).size;
if (duplicateIds) throw new Error(`Duplicate mutation IDs: ${duplicateIds}`);

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run"), unitOnly = args.includes("--unit-only");
if (dryRun) console.log(`Duplicate mutation IDs: ${duplicateIds}`);
const skipFinal = args.includes("--skip-final");
const affectedAt = args.indexOf("--affected");
if (affectedAt !== -1 && (!args[affectedAt+1] || args[affectedAt+1].startsWith("--"))) throw Error("--affected requires base SHA");
const HARNESS_TRIGGERS = ["infra/scripts/mutation-check.mjs", ".github/workflows/bed4book-v1-server.yml",
  "package.json", "package-lock.json", "tests/helpers/"];
const changed = affectedAt < 0 ? null : new Set(execFileSync("git",["diff","--name-only",args[affectedAt+1]+"...HEAD"],{encoding:"utf8"}).trim().split("\n").filter(Boolean));
const harnessChanged = changed !== null && [...changed].some(f => HARNESS_TRIGGERS.some(t => f === t || f.startsWith(t)));
const reasons = m => changed === null ? ["full-sweep"] : harnessChanged ? ["full-sweep:harness"] : [
  ...m.edits.map(e=>e[0]).filter(f=>changed.has(f)).map(f=>"edit:"+f),
  ...m.tests.filter(f=>changed.has(f)).map(f=>"test:"+f)
];
// --list-json honours --affected so the plan job shards only the selected IDs.
if (args.includes("--list-json")) {
  const ids = changed === null || harnessChanged ? M : M.filter(m => reasons(m).length > 0);
  console.log(JSON.stringify(ids.map(m => m.id)));
  process.exit(0);
}
const onlyArg = args[args.indexOf("--only") + 1];
const candidates = args.includes("--only") ? M.filter(m => onlyArg.split(",").includes(m.id)) : M;
if (harnessChanged) {
  const hits = [...changed].filter(f => HARNESS_TRIGGERS.some(t => f === t || f.startsWith(t)));
  console.log(`FULL SWEEP: harness change (${hits.join(", ")}): every anchor must be exercised; the plan job spreads this set across the shards.`);
}
const selected = candidates.filter(m=>reasons(m).length>0);
console.log(`AFFECTED: ${selected.length}/${candidates.length} [${selected.map(m=>m.id).join(",") || "0 affected — PASS"}]`);
for (const m of selected) console.log(`SELECT ${m.id}: ${reasons(m).join(", ")}`);
if (!selected.length) process.exit(0);
const files = [...new Set(M.flatMap(m => m.edits.map(e => e[0])))];

// ---- refuse to start on a dirty tree: restoring must yield the committed bytes
for (const f of files) {
  if (spawnSync("git", ["diff", "--quiet", "HEAD", "--", f]).status !== 0) { console.error(`${f} has uncommitted changes; commit or stash first.`); process.exit(2); }
}
const originals = new Map(files.map(f => [f, readFileSync(f, "utf8")]));
const restoreAll = () => { for (const [f, src] of originals) writeFileSync(f, src); };
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { restoreAll(); process.exit(130); });
process.on("exit", restoreAll);

function apply(m) {
  const touched = new Map();
  for (const [f, find, repl] of m.edits) {
    const src = touched.get(f) ?? originals.get(f);
    const n = src.split(find).length - 1;
    if (n !== 1) throw new Error(`${m.id}: patch for ${f} matches ${n} times (expected exactly 1) — update the mutation`);
    touched.set(f, src.replace(find, () => repl));
  }
  for (const [f, src] of touched) writeFileSync(f, src);
  return [...touched.keys()];
}
function restore(touched) {
  for (const f of touched) writeFileSync(f, originals.get(f));
  for (const f of touched) if (spawnSync("git", ["diff", "--quiet", "HEAD", "--", f]).status !== 0) throw new Error(`${f} was not restored`);
}

// ---- throwaway database
let dbUrl = "", adminUrl = "", dbName = "";
function setupDatabase() {
  adminUrl = process.env.ADMIN_URL || "";
  if (!adminUrl) { console.error("ADMIN_URL (local maintenance database, e.g. .../postgres) is required."); process.exit(2); }
  if (process.env.NODE_ENV === "production") { console.error("Refusing to run with NODE_ENV=production."); process.exit(2); }
  const u = new URL(adminUrl);
  const host = u.hostname || u.searchParams.get("host") || "";
  if (!(host === "" || host.startsWith("/") || ["localhost", "127.0.0.1", "[::1]", "::1"].includes(host))) {
    console.error(`Refusing non-local database host "${host}". Mutation tests only run against a local throwaway server.`); process.exit(2);
  }
  dbName = `bed4book_mutation_${process.pid}`;
  execFileSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-qc", `CREATE DATABASE ${dbName}`]);
  const d = new URL(adminUrl); d.pathname = `/${dbName}`; dbUrl = d.toString();
  execFileSync("npx", ["tsx", "server/migrate.ts"], { env: { ...process.env, DATABASE_URL: dbUrl }, stdio: ["ignore", "ignore", "inherit"] });
  process.on("exit", () => { try { execFileSync("psql", [adminUrl, "-qc", `DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`]); } catch { /* best effort */ } });
}

/** Runs the server test suite; returns the ids of failed tests (first word of the test name) and full names. */
function runTests() {
  const startedAt = Date.now();
  const cmd = unitOnly
    ? ["tsx", ["--test", "--test-concurrency=1", "--test-reporter=tap", "tests/server/rules.test.ts", "tests/server/security.test.ts"]]
    : ["npm", ["run", "test:server"]];
  const r = spawnSync(cmd[0], cmd[1], {
    encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
    env: unitOnly ? { ...process.env, DATABASE_URL: "", CI: "", NODE_ENV: "test" }
                  : { ...process.env, DATABASE_URL: dbUrl, CI: "true", NODE_ENV: "test", TRUST_PROXY: "", NODE_OPTIONS: "--test-reporter=tap" }
  });
  const out = r.stdout + r.stderr;
  const failed = new Set(), names = [];
  for (const line of out.split("\n")) {
    const m = /^\s*not ok \d+ - (.+?)(?:\s+#.*)?$/.exec(line);
    if (!m) continue;
    const name = m[1]; names.push(name);
    if (/no explicit row locks/.test(name)) failed.add("static");
    failed.add(name.split(/\s+/)[0]);
    failed.add(name);
  }
  const total = /# tests (\d+)/.exec(out)?.[1], pass = /# pass (\d+)/.exec(out)?.[1], fail = /# fail (\d+)/.exec(out)?.[1];
  return { failed, names, summary: `tests=${total} pass=${pass} fail=${fail}`, code: r.status, total: Number(total ?? 0), elapsedMs: Date.now() - startedAt };
}

let allOk = true;
if (!dryRun) {
  if (!unitOnly) setupDatabase();
  const base = runTests();
  console.log(`baseline: ${base.summary}`);
  if (base.code !== 0 || base.failed.size) { console.error(`baseline is not green: ${[...base.failed].join(", ")}`); process.exit(1); }
}
console.log(`| Mutation | Geçici hata | Beklenen kırmızı${unitOnly ? " (entegrasyon)" : ""} | Gerçek kırmızı${unitOnly ? " (birim)" : ""} | Sonuç |\n|---|---|---|---|---|`);
for (const m of selected) {
  let touched = [];
  try {
    touched = apply(m);
    if (dryRun) { console.log(`| ${m.id} | ${m.what} | ${m.expect.join(", ")} | (dry run) | patch applies |`); continue; }
    if (unitOnly && !m.unit) { console.log(`| ${m.id} | ${m.what} | ${m.expect.join(", ")} | — | DOĞRULANAMADI (veritabanlı test gerekli) |`); continue; }
    const r = runTests();
    if (r.total === 0 || r.elapsedMs < 5000) throw new Error(`RUNNER_ERROR: ${m.id} ran ${r.total} tests in ${r.elapsedMs}ms (${r.summary}); refusing KAÇTI/YAKALANDI classification`);
    const red = unitOnly ? r.names : [...r.failed];
    const caught = unitOnly ? m.unit.every(u => r.names.some(n => n.startsWith(u))) : m.expect.every(e => r.failed.has(e));
    allOk &&= caught;
    console.log(`| ${m.id} | ${m.what} | ${m.expect.join(", ")} | ${red.join(", ") || "—"} | ${caught ? "YAKALANDI" : "KAÇTI"} |`);
  } catch (e) {
    allOk = false; console.log(`| ${m.id} | ${m.what} | ${m.expect.join(", ")} | — | HATA: ${e.message} |`);
  } finally {
    restore(touched);
  }
}
if (spawnSync("git", ["diff", "--quiet", "HEAD", "--", ...files]).status !== 0) { console.error("source files differ from HEAD after the run"); allOk = false; }
else console.log(`\nall mutated files restored: git diff --quiet HEAD -- ${files.join(" ")} → clean`);
if (!dryRun && !skipFinal) {
  const fin = runTests();
  console.log(`final run (no mutation): ${fin.summary}`);
  allOk &&= fin.code === 0 && fin.failed.size === 0;
}
process.exit(allOk ? 0 : 1);
