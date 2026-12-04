// Durable history projection for an explicit, selected Excel price revision. Kept separate from new imports.
import type { PoolClient } from "pg";
import type { HotelPlan } from "./plan";
import { nights } from "./plan";
import type { RevisionPriceChange } from "./revision-approval";
import { ExcelRevisionStopped } from "./revision-transaction";

export function projectApprovedRevision(previous: HotelPlan, changes: readonly RevisionPriceChange[]): HotelPlan {
  const next = structuredClone(previous);
  const touched = new Set<string>();
  for (const {before,after} of changes) {
    const rooms = next.rooms.filter(r => r.name === before.room);
    const stay = nights(before.from,before.to);
    if (rooms.length !== 1 || !stay || next.concept !== before.board || next.currency !== before.currency)
      throw new ExcelRevisionStopped("REVISION_PREVIEW_STALE");
    const room = rooms[0]!;
    const cells = room.priceCells ?? [];
    const indices = cells.flatMap((cell,index) => (
      cell.from===before.from && cell.to===before.to && cell.currency===before.currency && cell.combination.label===before.combination &&
      cell.amount===before.amount && cell.source.sheet===before.source.sheet && cell.source.cell===before.source.cell ? [index] : []));
    if (indices.length!==1) throw new ExcelRevisionStopped("REVISION_PREVIEW_STALE");
    const position = indices[0]!;
    const touchedDates = new Map(room.dates.map((d,i) => [d,i]));
    for (const date of stay) {
      const n = touchedDates.get(date), key = JSON.stringify([room.name,date]);
      if (n===undefined || touched.has(key) || room.prices[n]!==before.amount || room.occupancy[n]?.dbl!==Number(before.amount))
        throw new ExcelRevisionStopped("REVISION_NIGHT_CHANGED");
      touched.add(key);
      room.prices[n]=after.amount;
      room.occupancy[n]={...room.occupancy[n]!,dbl:Number(after.amount)};
    }
    cells[position]={...cells[position]!,amount:after.amount,source:{...after.source}};
    room.occupancyPrices=[...new Map(room.occupancy.filter((o):o is Record<string,number>=>o!==null).map(o=>[JSON.stringify(o),o])).values()];
  }
  return next;
}

// The price writer calls this in the same transaction, after winning its live compare-and-set.
// Existing import history is append-only; the new record must already own the original Excel bytes.
export async function finalizeApprovedRevisionVersion(db: Pick<PoolClient,"query">, input: {
  reviewId: string; ownerAgencyId: string; contractId: string; hotelId: string; version: string; projected: HotelPlan;
  changes: readonly RevisionPriceChange[]; priorImportId: string; ratePlanIds: readonly string[];
}) {
  const claimed = await db.query(`UPDATE contract_imports AS i SET status='confirmed', confirmed_at=now(),
      preview=i.preview || jsonb_build_object('approvedPlans',$5::jsonb),
      result=$6::jsonb
    WHERE i.id=$1 AND i.owner_agency_id=$2 AND i.status='preview'
      AND i.preview->>'kind'='target-contract-revision'
      AND i.preview->>'targetContractId'=$3 AND i.preview->>'version'=$4
      AND EXISTS (SELECT 1 FROM contract_import_originals o WHERE o.import_id=i.id)`,
    [input.reviewId,input.ownerAgencyId,input.contractId,input.version,JSON.stringify([input.projected]),
      JSON.stringify({hotels:[{index:0,name:input.projected.name,hotelId:input.hotelId,contractId:input.contractId}],changes:input.changes,
        previousVersion:input.priorImportId})]);
  if (claimed.rowCount!==1) throw new ExcelRevisionStopped("REVISION_ARCHIVE_UNAVAILABLE");
  const entries=input.projected.rooms.filter(r=>r.dates.length).map(r=>({name:r.name,price_cells:r.priceCells??[],occupancy:r.occupancyPrices}));
  const plans = await db.query(`UPDATE rate_plans AS p SET import_meta = p.import_meta ||
      jsonb_build_object('importId',$4::text,'priceCells',e.price_cells,'occupancyPrices',e.occupancy)
    FROM contract_rate_plans cp, rooms r JOIN hotels h ON h.id=r.hotel_id
    JOIN jsonb_to_recordset($6::jsonb) e(name text,price_cells jsonb,occupancy jsonb) ON e.name=r.name
    WHERE p.id=cp.rate_plan_id AND p.room_id=r.id AND cp.contract_id=$1 AND h.owner_agency_id=$2 AND h.id=$3
      AND p.import_meta->>'importId'=$5 AND p.id=ANY($7::uuid[])`,
    [input.contractId,input.ownerAgencyId,input.hotelId,input.reviewId,input.priorImportId,JSON.stringify(entries),[...input.ratePlanIds]]);
  if (plans.rowCount!==input.ratePlanIds.length || plans.rowCount!==entries.length)
    throw new ExcelRevisionStopped("REVISION_PREVIEW_STALE");
  return { versionId:input.reviewId };
}
