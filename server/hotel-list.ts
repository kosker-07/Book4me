// S1-111 step 3: one filter/paging spec for both hotel lists (admin + back office).
// Filters only narrow; the caller's tenant scope stays in its own WHERE clause and every filter
// predicate is AND-ed after it, so a foreign id can only produce an empty page.
import { httpError } from "./http";
import { ListQuery, ListSpec, listPage, parseListQuery } from "./list-query";
import { UUID_RE } from "./validation";
import { pool } from "./db";

export const HOTEL_STATUSES = ["draft", "active", "inactive"] as const;
export const HOTEL_OWNER_TYPES = ["master", "sub"] as const;
export const HOTEL_STARS = ["1", "2", "3", "4", "5"] as const;

/** `openTo=market` = a whole-market allow rule; `openTo=<uuid>` = an active publication to that agency. */
export const HOTEL_LIST_SPEC: ListSpec = {
  q: {},
  enums: { status: HOTEL_STATUSES, ownerType: HOTEL_OWNER_TYPES, stars: HOTEL_STARS },
  texts: ["region", "openTo"],
  flags: ["contractValid", "stopSale"],
  sort: ["name", "location", "status", "created_at"],
  defaultSort: "name"
};

const HOTEL_SORT_COLUMNS: Record<string, string> = {
  name: "h.name", location: "h.location", status: "h.status", created_at: "h.created_at"
};

/** Clients that send no paging parameter keep the row cap they had before paging existed. */
export const hotelListQuery = (query: Record<string, unknown>, legacyLimit: number) => parseListQuery(query, {
  ...HOTEL_LIST_SPEC,
  defaultLimit: query.limit === undefined && query.offset === undefined && query.cursor === undefined
    ? legacyLimit : undefined
});

const contractValidSql = `EXISTS (SELECT 1 FROM hotel_contracts hc WHERE hc.hotel_id = h.id AND hc.status = 'active'
  AND (hc.valid_from IS NULL OR hc.valid_from <= CURRENT_DATE) AND (hc.valid_to IS NULL OR hc.valid_to >= CURRENT_DATE))`;
const stopSaleSql = `EXISTS (SELECT 1 FROM hotel_stop_sales ss WHERE ss.hotel_id = h.id
  AND ss.from_date <= CURRENT_DATE AND ss.to_date >= CURRENT_DATE)`;

/** Predicate builders; each binds its own values so the page and count queries number them independently. */
export function hotelListFilters(q: ListQuery) {
  const preds: Array<(bind: (value: unknown) => string) => string> = [];
  const { region, openTo, status, ownerType, stars, contractValid, stopSale } = q.values;
  if (q.q) preds.push(bind => {
    const p = bind(q.q);
    return `(position(lower(${p}) in lower(h.name)) > 0 OR position(lower(${p}) in lower(h.location)) > 0)`;
  });
  if (region) preds.push(bind => `lower(h.location) = lower(${bind(region)})`);
  if (stars) preds.push(bind => `substring(h.category from '^[0-9]+') = ANY(${bind(stars)}::text[])`);
  if (status) preds.push(bind => `h.status = ANY(${bind(status)}::text[])`);
  if (ownerType) preds.push(bind => `a.type = ANY(${bind(ownerType)}::text[])`);
  if (contractValid !== undefined) preds.push(() => contractValid ? contractValidSql : `NOT ${contractValidSql}`);
  if (stopSale !== undefined) preds.push(() => stopSale ? stopSaleSql : `NOT ${stopSaleSql}`);
  if (openTo) {
    if (openTo === "market")
      // A seller-wide rule (hotel_id NULL) opens the whole seller's stock; deny always beats allow.
      preds.push(() => `EXISTS (SELECT 1 FROM marketplace_distribution_rules d
        WHERE d.seller_agency_id = h.owner_agency_id AND (d.hotel_id IS NULL OR d.hotel_id = h.id)
          AND d.effect = 'allow' AND d.active AND d.buyer_agency_id IS NULL)
        AND NOT EXISTS (SELECT 1 FROM marketplace_distribution_rules d
        WHERE d.seller_agency_id = h.owner_agency_id AND (d.hotel_id IS NULL OR d.hotel_id = h.id)
          AND d.effect = 'deny' AND d.active AND d.buyer_agency_id IS NULL)`);
    else if (typeof openTo === "string" && UUID_RE.test(openTo))
      preds.push(bind => `EXISTS (SELECT 1 FROM agency_hotel_sales s
        WHERE s.hotel_id = h.id AND s.agency_id = ${bind(openTo)} AND s.active)`);
    else throw httpError(400, "INVALID_FILTER");
  }
  return preds;
}

function hotelWhere(scopeSql: string, scopeParams: unknown[], preds: ReturnType<typeof hotelListFilters>) {
  const params = [...scopeParams];
  const bind = (value: unknown) => { params.push(value); return `$${params.length}`; };
  const sql = [`(${scopeSql})`, ...preds.map(p => p(bind))].join(" AND ");
  return { sql, params, nextIndex: params.length + 1 };
}

/** Runs the page and the matching total over the same scope + filters. */
export async function hotelListPage(columns: string, scopeSql: string, scopeParams: unknown[], q: ListQuery) {
  const preds = hotelListFilters(q);
  const page = hotelWhere(scopeSql, scopeParams, preds);
  const count = hotelWhere(scopeSql, scopeParams, preds);
  const dir = q.sort?.dir === "desc" ? "DESC" : "ASC";
  const key = HOTEL_SORT_COLUMNS[q.sort?.key ?? "name"];
  const rows = await pool.query(
    `SELECT ${columns} FROM hotels h JOIN agencies a ON a.id = h.owner_agency_id
      WHERE ${page.sql} ORDER BY ${key} ${dir}, h.id LIMIT $${page.nextIndex}::int OFFSET $${page.nextIndex + 1}::int`,
    [...page.params, q.limit, q.offset]);
  const total = (await pool.query(
    `SELECT count(*)::int AS c FROM hotels h JOIN agencies a ON a.id = h.owner_agency_id WHERE ${count.sql}`,
    count.params)).rows[0].c;
  return listPage(rows.rows, total, q);
}
