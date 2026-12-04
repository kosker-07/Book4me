import test from "node:test";
import assert from "node:assert/strict";
import { parseListQuery, listPage, LIST_MAX_LIMIT } from "../../server/list-query";

const uuid = "11111111-1111-4111-8111-111111111111";
const badRequest = (fn: () => unknown, message = "INVALID_FILTER") =>
  assert.throws(fn, (e: any) => e.status === 400 && e.message === message);

test("LQ-1 defaults: limit 50, offset 0, empty strings become null", () => {
  const q = parseListQuery({});
  assert.equal(q.limit, 50);
  assert.equal(q.offset, 0);
  assert.equal(q.cursor, null);
  assert.equal(q.q, null);
  assert.equal(q.from, null);
  assert.equal(q.to, null);
  assert.equal(q.sort, null);
  assert.deepEqual(q.values, {});
});

test("LQ-2 limit is an integer between 1 and 200", () => {
  assert.equal(parseListQuery({ limit: "200" }).limit, LIST_MAX_LIMIT);
  assert.equal(parseListQuery({ limit: "1" }).limit, 1);
  for (const bad of ["0", "201", "-1", "1.5", "abc", ""])
    badRequest(() => parseListQuery({ limit: bad }));
});

test("LQ-3 offset is a non-negative integer; cursor wins over offset", () => {
  assert.equal(parseListQuery({ offset: "400" }).offset, 400);
  badRequest(() => parseListQuery({ offset: "-1" }));
  badRequest(() => parseListQuery({ offset: "x" }));
  const q = parseListQuery({ offset: "40", cursor: "120" });
  assert.equal(q.cursor, 120);
  assert.equal(q.offset, 120);
  badRequest(() => parseListQuery({ cursor: "abc" }));
});

test("LQ-4 q is trimmed and capped at 120 chars when enabled", () => {
  assert.equal(parseListQuery({ q: "  Antalya " }, { q: {} }).q, "Antalya");
  assert.equal(parseListQuery({ q: "   " }, { q: {} }).q, null);
  badRequest(() => parseListQuery({ q: "x".repeat(121) }, { q: {} }));
  badRequest(() => parseListQuery({ q: ["a", "b"] }, { q: {} }));
});

test("LQ-5 from/to must be real calendar dates and from <= to", () => {
  const q = parseListQuery({ from: "2026-01-01", to: "2026-02-01" }, { dates: ["from", "to"] });
  assert.equal(q.from, "2026-01-01");
  assert.equal(q.to, "2026-02-01");
  badRequest(() => parseListQuery({ from: "2026-02-30" }, { dates: ["from"] }));
  badRequest(() => parseListQuery({ from: "2026-03-01", to: "2026-02-01" }, { dates: ["from", "to"] }));
  assert.equal(parseListQuery({ to: "2026-02-01" }, { dates: ["from"] }).from, null);
});

test("LQ-6 enums accept one value, a comma list or a repeated parameter", () => {
  const spec = { enums: { status: ["active", "passive"] as const } };
  assert.deepEqual(parseListQuery({ status: "active" }, spec).values.status, ["active"]);
  assert.deepEqual(parseListQuery({ status: "active,passive" }, spec).values.status, ["active", "passive"]);
  assert.deepEqual(parseListQuery({ status: ["active", "active"] }, spec).values.status, ["active"]);
  badRequest(() => parseListQuery({ status: "deleted" }, spec));
});

test("LQ-7 ids must be uuids and stay out of the SQL until bound", () => {
  const spec = { ids: ["agencyId"] };
  assert.deepEqual(parseListQuery({ agencyId: uuid }, spec).values.agencyId, uuid);
  badRequest(() => parseListQuery({ agencyId: "1" }, spec));
});

test("LQ-8 flags parse to booleans", () => {
  const spec = { flags: ["stopSale"] as const };
  assert.equal(parseListQuery({ stopSale: "true" }, spec).values.stopSale, true);
  assert.equal(parseListQuery({ stopSale: "0" }, spec).values.stopSale, false);
  badRequest(() => parseListQuery({ stopSale: "maybe" }, spec));
});

test("LQ-9 sort accepts allowed keys with asc/desc and defaults when asked", () => {
  const spec = { sort: ["name", "created_at"] as const, defaultSort: "-created_at" };
  assert.deepEqual(parseListQuery({ sort: "name" }, spec).sort, { key: "name", dir: "asc" });
  assert.deepEqual(parseListQuery({ sort: "-name" }, spec).sort, { key: "name", dir: "desc" });
  assert.deepEqual(parseListQuery({ sort: "name:desc" }, spec).sort, { key: "name", dir: "desc" });
  assert.deepEqual(parseListQuery({}, spec).sort, { key: "created_at", dir: "desc" });
  badRequest(() => parseListQuery({ sort: "password" }, spec));
});

test("LQ-10 listPage keeps items and adds total, limit, offset and nextCursor", () => {
  const q = parseListQuery({ limit: "2", offset: "4" });
  const page = listPage([{ id: "a" }, { id: "b" }], 9, q);
  assert.deepEqual(page.items, [{ id: "a" }, { id: "b" }]);
  assert.equal(page.total, 9);
  assert.equal(page.limit, 2);
  assert.equal(page.offset, 4);
  assert.equal(page.nextCursor, "6");
  assert.equal(listPage([{ id: "a" }], 5, q).nextCursor, null);
});

test("LQ-11 listPage never returns a cursor the parser would reject", () => {
  const beforeCap = parseListQuery({ offset:"999999", limit:"1" });
  const lastPermitted = listPage([{ id:"a" }], 1_000_003, beforeCap);
  assert.equal(lastPermitted.nextCursor, "1000000");
  const parsedLast = parseListQuery({ cursor:lastPermitted.nextCursor, limit:"1" });
  assert.equal(parsedLast.offset, 1_000_000);
  const lastPage = listPage([{ id:"b" }], 1_000_003, parsedLast);
  assert.equal(lastPage.nextCursor, null);
  assert.equal(lastPage.total, 1_000_003, "the offset cap must not falsify the total");
  const crossing = parseListQuery({ offset:"999999", limit:"2" });
  assert.equal(listPage([{ id:"a" }, { id:"b" }], 1_000_003, crossing).nextCursor, null);
  badRequest(() => parseListQuery({ cursor:"1000001" }));
});

test("LQ-12 an empty page cannot loop by reissuing the current cursor", () => {
  const page = listPage([], 10, parseListQuery({ cursor:"4", limit:"2" }));
  assert.equal(page.nextCursor, null);
  assert.equal(page.total, 10);
  assert.equal(page.offset, 4);
});
