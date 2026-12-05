// Read-only contract health check (S1.41 §2, S1-431).
// Reports findings for a contract: zero prices, price/allotment mismatches,
// default-capacity rooms, unknown ("Contract rate") boards, sourceless rate plans,
// period gaps and overlapping contract periods. Never writes anything.
import { pool } from "./db";

const DEFAULT_CAPACITY = { adults: 2, children: 0 };

export interface HealthFinding {
  type: "zero_or_missing_price" | "price_without_allotment" | "allotment_without_price"
    | "default_capacity" | "capacity_conflict"
    | "unknown_board" | "no_source" | "period_gap" | "period_overlap"
    | "expired_offer_on_sale";
  contractId: string;
  ratePlanId?: string;
  roomId?: string;
  stayDate?: string;
  detail: string;
}

function num(v: unknown): number { return Number(v ?? 0); }
function isoDate(v: unknown): string { return (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10); }

export async function contractHealth(database: { query: (...a: unknown[]) => Promise<any> }, contractId: string, businessDate?: string): Promise<{ findings: HealthFinding[] }> {
  const findings: HealthFinding[] = [];
  const contract = (await database.query("SELECT id, hotel_id, valid_from, valid_to FROM hotel_contracts WHERE id = $1", [contractId])).rows[0];
  if (!contract) return { findings };

  const plans = (await database.query(
    `SELECT rp.id AS rate_plan_id, rp.board_name, rp.active, rp.import_meta, r.id AS room_id, r.max_adults, r.max_children,
            EXISTS (SELECT 1 FROM audit_logs a WHERE a.entity_type = 'rate_plan' AND a.entity_id = rp.id::text
                      AND a.action IN ('rate_plan.created', 'rate_plan.updated')) AS manual_editor
       FROM contract_rate_plans crp
       JOIN rate_plans rp ON rp.id = crp.rate_plan_id
       JOIN rooms r ON r.id = rp.room_id
      WHERE crp.contract_id = $1`, [contractId])).rows;

  const vf = contract.valid_from, vt = contract.valid_to;
  const hasPeriod = vf !== null && vt !== null;
  const dayCount = hasPeriod ? Math.round((new Date(vt as string).getTime() - new Date(vf as string).getTime()) / 86400000) + 1 : 0;

  for (const rp of plans) {
    const meta = rp.import_meta ?? null;
    const source = meta && typeof meta === "object" ? (meta as { source?: unknown }).source : undefined;

    if (rp.board_name === "Contract rate") {
      findings.push({ type: "unknown_board", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
        detail: 'pansiyon adı "Contract rate" (belirtilmemiş)' });
    }
    if (!source && !rp.manual_editor) {
      findings.push({ type: "no_source", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
        detail: "kaynağı olmayan değer" });
    }
    if ((rp.max_adults ?? 0) === DEFAULT_CAPACITY.adults && (rp.max_children ?? 0) === DEFAULT_CAPACITY.children) {
      findings.push({ type: "default_capacity", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
        detail: `oda kapasitesi varsayılan ${DEFAULT_CAPACITY.adults}/${DEFAULT_CAPACITY.children}` });
    }

    if (hasPeriod) {
      const nights = (await database.query(
        `SELECT stay_date, price, allotment FROM inventory_daily
          WHERE rate_plan_id = $1 AND stay_date BETWEEN $2 AND $3 ORDER BY stay_date`,
        [rp.rate_plan_id, vf, vt])).rows;

      if (nights.length < dayCount) {
        findings.push({ type: "period_gap", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
          detail: `dönem içinde ${dayCount - nights.length} gece için envanter kaydı eksik` });
      }

      const byDate = new Map<string, { price: unknown; allotment: unknown }>();
      for (const n of nights) byDate.set(isoDate(n.stay_date), { price: n.price, allotment: n.allotment });

      const periodStart = new Date(vf as string).getTime(), periodEnd = new Date(vt as string).getTime();
      for (let ts = periodStart; ts <= periodEnd; ts += 86400000) {
        const dateStr = new Date(ts).toISOString().slice(0, 10);
        const night = byDate.get(dateStr);
        if (!night) {
          findings.push({ type: "zero_or_missing_price", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
            stayDate: dateStr, detail: `fiyat eksik (${dateStr})` });
          continue;
        }
        const price = night.price === null ? null : num(night.price), allotment = num(night.allotment);
        if (price === null) {
          findings.push({ type: "zero_or_missing_price", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
            stayDate: dateStr, detail: `fiyat eksik (${dateStr})` });
        } else if (price === 0) {
          findings.push({ type: "zero_or_missing_price", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
            stayDate: dateStr, detail: `fiyat 0,00 (${dateStr})` });
        } else if (allotment === 0) {
          findings.push({ type: "price_without_allotment", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
            stayDate: dateStr, detail: `fiyat var ama kontenjan 0 (${dateStr})` });
        }
        if (allotment > 0 && price === 0) {
          findings.push({ type: "allotment_without_price", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
            stayDate: dateStr, detail: `kontenjan var ama fiyat 0,00 (${dateStr})` });
        }
      }

      if (rp.active && businessDate) {
        const expired = (await database.query(
          `SELECT so.sale_to::text AS sale_to FROM special_offers so
            JOIN special_offer_rooms sor ON sor.special_offer_id = so.id AND sor.room_id = $1 AND sor.hotel_id = $2
            WHERE so.active = true AND (so.sale_to < $3 OR so.stay_to < $3)
            ORDER BY so.sale_to`,
          [rp.room_id, contract.hotel_id, businessDate])).rows;
        for (const e of expired) {
          findings.push({ type: "expired_offer_on_sale", contractId: contract.id, ratePlanId: rp.rate_plan_id, roomId: rp.room_id,
            stayDate: e.sale_to as string, detail: `süresi geçmiş ama satışta görünen teklif (${e.sale_to})` });
        }
      }
    }
  }

  if (hasPeriod) {
    const overlap = (await database.query(
      `SELECT id FROM hotel_contracts WHERE hotel_id = $1 AND id <> $2
        AND valid_from IS NOT NULL AND valid_to IS NOT NULL
        AND valid_from <= $3 AND valid_to >= $4`,
      [contract.hotel_id, contract.id, vt, vf])).rows;
    if (overlap.length) {
      findings.push({ type: "period_overlap", contractId: contract.id,
        detail: "aynı otelde başka bir kontratla dönem çakışması" });
    }
  }

  return { findings };
}
