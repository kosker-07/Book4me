// S1.41 S1-434/438/448: transaction boundary for the approved Excel price-only path.
// No endpoint is attached here. The caller must load an authorized snapshot and provide an archive writer.
import { planApprovedRevision, type RevisionApprovalSnapshot, type RevisionPriceChange } from "./revision-approval";
import { prepareRevisionNightlyPrices, type RevisionInventoryNight } from "./revision-nightly";

type ApprovalSubmitted = { approve: boolean; contractId: string; previewVersion: string; selectedRowIds: readonly string[] };
type ContractScope = { ownerAgencyId: string; contractId: string; actorId: string };
type RevisionQuery = (sql: string, args: unknown[]) => Promise<{ rowCount: number | null }>;
type RevisionTransaction = { query: RevisionQuery };
type VerifiedSnapshot = { snapshot: RevisionApprovalSnapshot; inventory: readonly RevisionInventoryNight[];
  effectiveFrom: string; separatelyApprovedVersion?: string };
type ArchiveInput = { scope: ContractScope; previewVersion: string; workbookHash: string;
  changes: readonly RevisionPriceChange[]; updatedNights: number };

export class ExcelRevisionStopped extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; this.name = "ExcelRevisionStopped"; }
}

// No reservation, availability, capacity or terms columns are written by this statement.
const replacePrices = `UPDATE inventory_daily AS d SET
    price = request.next_price, occupancy_prices = request.next_occupancy
  FROM jsonb_to_recordset($3::jsonb) AS request(rate_plan_id uuid, stay_date date, expected_price numeric,
    expected_occupancy jsonb, expected_currency text, next_price numeric, next_occupancy jsonb)
  JOIN contract_rate_plans AS cp ON cp.rate_plan_id = request.rate_plan_id
  JOIN rate_plans AS p ON p.id = cp.rate_plan_id
  JOIN rooms AS r ON r.id = p.room_id
  JOIN hotels AS h ON h.id = r.hotel_id
  JOIN hotel_contracts AS c ON c.id = cp.contract_id AND c.hotel_id = h.id
  WHERE cp.contract_id = $1 AND h.owner_agency_id = $2 AND c.status = 'active'
    AND p.active AND p.currency::text = request.expected_currency
    AND d.rate_plan_id = request.rate_plan_id AND d.stay_date = request.stay_date
    AND d.price = request.expected_price AND d.occupancy_prices IS NOT DISTINCT FROM request.expected_occupancy`;

export async function commitApprovedExcelPrices<T extends RevisionTransaction>(deps: {
  // Must roll back whenever the callback throws and re-check scope in the loader.
  transaction: <R>(callback: (tx: T) => Promise<R>) => Promise<R>;
  loadAuthorizedSnapshot: (tx: T, scope: ContractScope) => Promise<VerifiedSnapshot>;
  // Stores old/new values and Excel sources together with version and attribution in the same transaction.
  archiveAndAudit: (tx: T, data: ArchiveInput) => Promise<{ versionId: string }>;
}, scope: ContractScope, input: ApprovalSubmitted): Promise<{ updatedNights: number; versionId: string }> {
  if (!input.approve) throw new ExcelRevisionStopped("REVISION_APPROVAL_REQUIRED");
  if (input.contractId !== scope.contractId) throw new ExcelRevisionStopped("REVISION_PREVIEW_STALE");
  return deps.transaction(async tx => {
    const source = await deps.loadAuthorizedSnapshot(tx, scope);
    if (source.snapshot.contractId !== scope.contractId) throw new ExcelRevisionStopped("REVISION_PREVIEW_STALE");
    const chosen = planApprovedRevision(source.snapshot, { ...input, verifiedSecondApproval: source.separatelyApprovedVersion });
    if (!chosen.ok) throw new ExcelRevisionStopped(chosen.error);
    const nightly = prepareRevisionNightlyPrices(scope.contractId, source.effectiveFrom, chosen.changes, source.inventory);
    if (!nightly.ok) throw new ExcelRevisionStopped(nightly.error);
    const currencies = new Map(source.inventory.filter(n => n.contractId === scope.contractId).map(n => [n.ratePlanId, n.currency]));
    const updates = nightly.updates.map(n => ({
      rate_plan_id:n.ratePlanId, stay_date:n.date, expected_price:n.expectedPrice,
      expected_occupancy:n.expectedOccupancy, expected_currency:currencies.get(n.ratePlanId), next_price:n.nextPrice, next_occupancy:n.nextOccupancy,
    }));
    const changed = await tx.query(replacePrices, [scope.contractId, scope.ownerAgencyId, JSON.stringify(updates)]);
    if (changed.rowCount !== updates.length) throw new ExcelRevisionStopped("REVISION_NIGHT_CHANGED");
    const version = await deps.archiveAndAudit(tx, { scope, previewVersion: input.previewVersion,
      workbookHash: source.snapshot.workbookHash, changes: chosen.changes, updatedNights: updates.length });
    if (!version.versionId?.trim()) throw new ExcelRevisionStopped("REVISION_ARCHIVE_UNAVAILABLE");
    return { updatedNights: updates.length, versionId: version.versionId };
  });
}
