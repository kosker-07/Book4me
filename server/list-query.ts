// Shared parser for list endpoints: q, dates, enums, ids, flags, paging and sort.
// Filters only narrow; tenant scope stays in the caller's WHERE clause.
import { httpError } from "./http";
import { isCalendarDate, UUID_RE } from "./validation";

export const LIST_MAX_LIMIT = 200;
export const LIST_DEFAULT_LIMIT = 50;
const MAX_OFFSET = 1_000_000;
const DEFAULT_Q_MAX = 120;

export type ListSpec = {
  q?: { max?: number };
  dates?: readonly string[];
  enums?: Record<string, readonly string[]>;
  ids?: readonly string[];
  texts?: readonly string[];
  flags?: readonly string[];
  sort?: readonly string[];
  defaultSort?: string;
  defaultLimit?: number;
  maxLimit?: number;
};

export type ListSort = { key: string; dir: "asc" | "desc" };
export type ListValue = string | string[] | boolean;
export type ListQuery = {
  q: string | null;
  from: string | null;
  to: string | null;
  limit: number;
  offset: number;
  cursor: number | null;
  sort: ListSort | null;
  values: Record<string, ListValue>;
};

const invalid = () => httpError(400, "INVALID_FILTER");
const one = (v: unknown) => (typeof v === "string" ? v.trim() : Array.isArray(v) && v.length === 1 ? String(v[0]).trim() : "");
const list = (v: unknown) => (Array.isArray(v) ? v.flatMap(s => String(s).split(",")) : String(v).split(","))
  .map(s => s.trim()).filter(Boolean);
const integer = (v: unknown, min: number, max: number) => {
  if (typeof v !== "string" || !/^\d+$/.test(v.trim())) throw invalid();
  const n = Number(v.trim());
  if (n < min || n > max) throw invalid();
  return n;
};

export function parseListQuery(query: Record<string, unknown>, spec: ListSpec = {}): ListQuery {
  const { limit: rawLimit, offset: rawOffset, cursor: rawCursor, sort: rawSort } = query;

  const limit = rawLimit === undefined ? spec.defaultLimit ?? LIST_DEFAULT_LIMIT : integer(rawLimit, 1, spec.maxLimit ?? LIST_MAX_LIMIT);
  const cursor = rawCursor === undefined ? null : integer(rawCursor, 0, MAX_OFFSET);
  const offset = cursor ?? (rawOffset === undefined ? 0 : integer(rawOffset, 0, MAX_OFFSET));

  let q: string | null = null;
  if (spec.q && query.q !== undefined) {
    if (typeof query.q !== "string") throw invalid();
    const text = query.q.trim();
    if (text.length > (spec.q.max ?? DEFAULT_Q_MAX)) throw invalid();
    q = text || null;
  }

  const dates = (names: readonly string[]) => names.map(name => {
    const raw = query[name];
    if (raw === undefined || raw === "") return null;
    const text = one(raw);
    if (!isCalendarDate(text)) throw invalid();
    return text;
  });
  const [from, to] = dates(["from", "to"]);
  if (from && to && to < from) throw invalid();
  for (const name of spec.dates ?? []) {
    if (name !== "from" && name !== "to" && query[name] !== undefined) {
      const text = one(query[name]);
      if (!isCalendarDate(text)) throw invalid();
    }
  }

  const values: Record<string, ListValue> = {};
  for (const [name, allowed] of Object.entries(spec.enums ?? {})) {
    if (query[name] === undefined || query[name] === "") continue;
    const picked = [...new Set(list(query[name]))];
    if (!picked.length || picked.some(v => !allowed.includes(v))) throw invalid();
    values[name] = picked;
  }
  for (const name of spec.ids ?? []) {
    if (query[name] === undefined || query[name] === "") continue;
    const text = one(query[name]);
    if (!UUID_RE.test(text)) throw invalid();
    values[name] = text;
  }
  for (const name of spec.texts ?? []) {
    if (query[name] === undefined || query[name] === "") continue;
    if (typeof query[name] !== "string") throw invalid();
    const text = (query[name] as string).trim();
    if (text.length > DEFAULT_Q_MAX) throw invalid();
    if (text) values[name] = text;
  }
  for (const name of spec.flags ?? []) {
    if (query[name] === undefined || query[name] === "") continue;
    const text = one(query[name]).toLowerCase();
    if (["true", "1", "yes"].includes(text)) values[name] = true;
    else if (["false", "0", "no"].includes(text)) values[name] = false;
    else throw invalid();
  }

  let sort: ListSort | null = null;
  if (rawSort !== undefined && rawSort !== "") {
    const text = one(rawSort);
    const desc = text.startsWith("-") || text.endsWith(":desc");
    const key = text.replace(/^-/, "").replace(/:(asc|desc)$/, "");
    if (!spec.sort?.includes(key)) throw invalid();
    sort = { key, dir: desc ? "desc" : "asc" };
  } else if (spec.defaultSort) {
    const desc = spec.defaultSort.startsWith("-");
    sort = { key: spec.defaultSort.replace(/^-/, ""), dir: desc ? "desc" : "asc" };
  }

  return { q, from: from ?? null, to: to ?? null, limit, offset, cursor, sort, values };
}

/** Keeps `items` for current clients and adds the page envelope. */
export function listPage<T>(items: T[], total: number, q: ListQuery) {
  const next = q.offset + items.length;
  // A cursor must advance and round-trip through the same request limit as an explicit offset.
  const nextCursor = items.length > 0 && next < total && next <= MAX_OFFSET ? String(next) : null;
  return { items, total, limit: q.limit, offset: q.offset, nextCursor };
}
