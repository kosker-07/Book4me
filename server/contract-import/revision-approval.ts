// S1.41 §§3–5: prepare exact, selected price changes after explicit approval.
// Pure by design: the authenticated transaction must re-read its snapshot and persist audit/history before enabling a writer.
import { createHash } from "node:crypto";
import type { RevisionDifference, RevisionRate } from "./revision-diff";

export type RevisionApprovalSnapshot = {
  contractId: string; workbookHash: string; baselineIdentity?: string;
  differences: readonly RevisionDifference[]; unresolvedCount: number;
};
export type RevisionPriceChange = { rowId: string; before: RevisionRate; after: RevisionRate };
type RevisionReviewError =
  "REVISION_APPROVAL_REQUIRED" | "REVISION_PREVIEW_STALE" | "REVISION_UNRESOLVED" |
  "REVISION_SELECTION_INVALID" | "REVISION_CHANGE_REQUIRES_SEPARATE_FLOW" | "REVISION_PRICE_REVIEW_REQUIRED";

const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const fields = (v: RevisionRate) => [v.room, v.board, v.from, v.to, v.combination, v.amount, v.currency, v.source.sheet, v.source.cell];
const side = (rows: readonly RevisionRate[]) => rows.map(v => JSON.stringify(fields(v))).sort();
export const identifyRevisionChange = (row: RevisionDifference) => hash([row.kind, side(row.system), side(row.workbook)]);
export const revisionPreviewVersion = (snapshot: RevisionApprovalSnapshot) => {
  return hash([snapshot.contractId, snapshot.workbookHash, snapshot.baselineIdentity ?? null, snapshot.unresolvedCount, snapshot.differences.map(identifyRevisionChange).sort()]);
};

export const revisionSelectionVersion = (snapshot: RevisionApprovalSnapshot, selectedRowIds: readonly string[]) =>
  hash([revisionPreviewVersion(snapshot), [...selectedRowIds].sort()]);
const minorUnits = (amount: string) => {
  const parts = /^(\d{1,14})(?:\.(\d{1,2}))?$/.exec(amount);
  return parts ? BigInt(parts[1]!) * 100n + BigInt((parts[2] ?? "").padEnd(2, "0")) : 0n;
};

export function planApprovedRevision(snapshot: RevisionApprovalSnapshot, approval: {
  approve: boolean; contractId: string; previewVersion: string; selectedRowIds: readonly string[];
  // Loaded by the server from the separate audited price approval; never trusted from a request body.
  verifiedSecondApproval?: string;
}): { ok: true; changes: RevisionPriceChange[] } | { ok: false; error: RevisionReviewError } {
  if (approval.approve !== true) return { ok: false, error: "REVISION_APPROVAL_REQUIRED" };
  if (approval.contractId !== snapshot.contractId || approval.previewVersion !== revisionPreviewVersion(snapshot))
    return { ok: false, error: "REVISION_PREVIEW_STALE" };
  if (!Number.isInteger(snapshot.unresolvedCount) || snapshot.unresolvedCount !== 0 ||
      snapshot.differences.some(d => d.kind === "unread" || d.kind === "ambiguous"))
    return { ok: false, error: "REVISION_UNRESOLVED" };
  const available = new Map(snapshot.differences.map(row => [identifyRevisionChange(row), row]));
  const ids = new Set(approval.selectedRowIds);
  if (!ids.size || ids.size !== approval.selectedRowIds.length || available.size !== snapshot.differences.length ||
      [...ids].some(id => !available.has(id)))
    return { ok: false, error: "REVISION_SELECTION_INVALID" };
  const changes: RevisionPriceChange[] = [];
  let needsSecond = false;
  for (const rowId of ids) {
    const row = available.get(rowId)!;
    // Restrict this path to price-only evidence. Changes to availability, contract scope, currency or sales conditions
    // use their own S1.41 rules; they must not be quietly treated as price edits.
    if (row.kind !== "price" || row.system.length !== 1 || row.workbook.length !== 1)
      return { ok: false, error: "REVISION_CHANGE_REQUIRES_SEPARATE_FLOW" };
    const before = row.system[0]!, after = row.workbook[0]!;
    if (before.currency !== after.currency || before.room !== after.room || before.board !== after.board ||
      before.from !== after.from || before.to !== after.to || before.combination !== after.combination)
      return { ok: false, error: "REVISION_CHANGE_REQUIRES_SEPARATE_FLOW" };
    const previousAmount = minorUnits(before.amount), nextAmount = minorUnits(after.amount);
    if (previousAmount <= 0n || nextAmount <= 0n)
      return { ok: false, error: "REVISION_CHANGE_REQUIRES_SEPARATE_FLOW" };
    const difference = nextAmount > previousAmount ? nextAmount - previousAmount : previousAmount - nextAmount;
    if (difference * 10n >= previousAmount) needsSecond = true;
    changes.push({ rowId, before, after });
  }
  if (needsSecond && approval.verifiedSecondApproval !== revisionSelectionVersion(snapshot, approval.selectedRowIds))
    return { ok: false, error: "REVISION_PRICE_REVIEW_REQUIRED" };
  return { ok: true, changes };
}
