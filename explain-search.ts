import { randomUUID } from "node:crypto";
import { pool } from "./server/db";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  
  // Get the sub agency ID
  const agency = await pool.query("SELECT id FROM agencies WHERE type = 'sub' AND active LIMIT 1");
  if (!agency.rows[0]) {
    console.log("No sub agency found");
    return;
  }
  const agencyId = agency.rows[0].id;
  console.log(`Agency ID: ${agencyId}`);
  
  // EXPLAIN ANALYZE the main search query
  const result = await pool.query(`
    EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
    SELECT rp.id AS rate_plan_id, rp.board_name, rp.currency, cur.minor_units, rp.cancellation_policy, rp.payment_terms, rp.sales_conditions,
            hc.id AS contract_id, hc.max_stay_nights AS contract_max_stay_nights,
            r.id AS room_id, r.name AS room_name, b4b_norm(r.name) AS room_key, r.max_adults, r.max_children,
            h.id AS hotel_id, h.name AS hotel_name, h.group_key AS hotel_group_key, h.location, h.category, h.amenities,
            s.markup_type, s.markup_value::text AS markup_value, s.source,
            CASE WHEN s.source = 'distribution_rule' THEN
              coalesce(marketplace_applicable_margin(h.owner_agency_id, coalesce(buyer.parent_agency_id, buyer.id), h.id), 0)::text
              ELSE '0' END AS platform_margin_percent,
            CASE WHEN s.source = 'distribution_rule' THEN coalesce(parent.marketplace_markup_percent, buyer.marketplace_markup_percent)::text
              ELSE '0' END AS buyer_markup_percent,
            CASE WHEN s.source = 'publication' AND h.owner_agency_id = buyer.parent_agency_id
              THEN coalesce(parent.platform_fee_percent, 0)::text ELSE '0' END AS platform_fee_percent,
            json_agg(json_build_object('date', d.stay_date::text, 'price', d.price::text, 'occ', d.occupancy_prices, 'min', d.min_stay, 'rel', d.release_days) ORDER BY d.stay_date) AS nights
       FROM effective_agency_sales($1) s
       JOIN agencies buyer ON buyer.id = s.agency_id AND buyer.active
       LEFT JOIN agencies parent ON parent.id = buyer.parent_agency_id
       JOIN rate_plans rp ON rp.id = s.rate_plan_id AND rp.active
       JOIN currencies cur ON cur.code = rp.currency AND cur.active
       JOIN contract_rate_plans crp ON crp.rate_plan_id = rp.id
       JOIN hotel_contracts hc ON hc.id = crp.contract_id AND hc.status = 'active'
            AND (hc.valid_from IS NULL OR hc.valid_from <= '2025-12-01'::date) AND (hc.valid_to IS NULL OR hc.valid_to >= '2025-12-03'::date - 1)
       JOIN rooms r ON r.id = rp.room_id AND r.active
       JOIN hotels h ON h.id = r.hotel_id AND h.status = 'active'
       JOIN agencies oa ON oa.id = h.owner_agency_id AND oa.active
       JOIN inventory_daily d ON d.rate_plan_id = rp.id
            AND d.stay_date >= '2025-12-01'::date AND d.stay_date < '2025-12-03'::date AND d.allotment - d.reserved >= 1
            AND NOT EXISTS (SELECT 1 FROM hotel_stop_sales ss
                             WHERE ss.hotel_id = h.id AND (ss.room_id IS NULL OR ss.room_id = r.id)
                               AND d.stay_date BETWEEN ss.from_date AND ss.to_date)
      WHERE s.agency_id = $1 AND s.active
      GROUP BY rp.id, cur.minor_units, hc.id, r.id, h.id, s.markup_type, s.markup_value, s.source, buyer.parent_agency_id, buyer.id, parent.marketplace_markup_percent, buyer.marketplace_markup_percent, parent.platform_fee_percent, h.owner_agency_id
     HAVING count(*) = 2
  `, [agencyId]);
  
  for (const row of result.rows) {
    console.log(row["QUERY PLAN"] || Object.values(row)[0]);
  }
  
  await pool.end();
}

main().catch(e => { console.error(e); process.exit(1); });
