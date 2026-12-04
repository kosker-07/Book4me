import test from "node:test";
import assert from "node:assert/strict";
import { compareContractRevision, type RevisionRate } from "../../server/contract-import/revision-diff";
import { identifyRevisionChange, planApprovedRevision, revisionPreviewVersion, revisionSelectionVersion } from "../../server/contract-import/revision-approval";

const a: RevisionRate = { room: "A", board: "AI", from: "2027-04-01", to: "2027-04-03", combination: "DOUBLE",
  amount: "1000.00", currency: "EUR", source: {sheet: "Rates", cell: "B8"} };
const b: RevisionRate = { ...a, room: "B", source: {sheet: "Rates", cell: "B11"} };
const a2 = {...a, amount: "1200.00"}, b2 = {...b, amount: "1300.00"};
const make = (system = [a,b], workbook = [a2,b2]) =>
  ({ contractId: "contract-A", workbookHash: "original-upload", differences: compareContractRevision(system, workbook), unresolvedCount: 0 });
const approve = (s: ReturnType<typeof make>, selectedRowIds = s.differences.map(identifyRevisionChange)) =>
  ({ approve: true, contractId: s.contractId, previewVersion: revisionPreviewVersion(s), selectedRowIds, verifiedSecondApproval: revisionSelectionVersion(s, selectedRowIds) });

test("S1.41 explicit approval prepares only the selected room price and preserves exact sources", () => {
  const snapshot = make();
  const id = identifyRevisionChange(snapshot.differences.find(row=>row.system[0]?.room==="A")!);
  const result = planApprovedRevision(snapshot, approve(snapshot,[id]));
  assert.deepEqual(result, {ok:true,changes:[{rowId:id,before:a,after:a2}]});
  assert.equal(b.amount,"1000.00");
  assert.deepEqual(planApprovedRevision(snapshot,{...approve(snapshot),approve:false}),{ok:false,error:"REVISION_APPROVAL_REQUIRED"});
});
test("S1.41 approval is invalid when current price, file or selected contract changed", () => {
  const before = make(), approved = approve(before);
  for (const current of [make([{...a,amount:"1100.00"}, b]),{...before,workbookHash:"another-upload"},{...before,contractId:"contract-B"}])
    assert.deepEqual(planApprovedRevision(current,approved),{ok:false,error:"REVISION_PREVIEW_STALE"});
  assert.equal(revisionPreviewVersion({...before,differences:[...before.differences].reverse()}), approved.previewVersion);
});
test("S1.41 unresolved evidence and ambiguous prices block any approval", () => {
  for (const snap of [{...make(),unresolvedCount:1}, make([a,b],[a2,{...a,amount:"1500.00"},b2])])
    assert.deepEqual(planApprovedRevision(snap,approve(snap)), {ok:false,error:"REVISION_UNRESOLVED"});
});
test("S1.41 duplicate, unknown, empty or non-price selections cannot produce writes", () => {
  const snap = make(), id = identifyRevisionChange(snap.differences[0]!);
  for (const ids of [[],["unknown"],[id,id]]) assert.deepEqual(planApprovedRevision(snap,approve(snap,ids)),{ok:false,error:"REVISION_SELECTION_INVALID"});
  for (const other of [make([a],[]), make([],[a2]), make([a],[{...a,currency:"USD"}])])
    assert.deepEqual(planApprovedRevision(other,approve(other)),{ok:false,error:"REVISION_CHANGE_REQUIRES_SEPARATE_FLOW"});
});

test("S1.41 at least 10% change needs a separately recorded approval for these exact rows", () => {
  const exact = make([a], [{...a, amount:"1100.00"}]);
  assert.deepEqual(planApprovedRevision(exact, {...approve(exact), verifiedSecondApproval:undefined}),
    {ok:false,error:"REVISION_PRICE_REVIEW_REQUIRED"});
  assert.equal(planApprovedRevision(exact, approve(exact)).ok,true);
  const below = make([a], [{...a, amount:"1099.99"}]);
  assert.equal(planApprovedRevision(below, {...approve(below), verifiedSecondApproval:undefined}).ok,true);
  const combined = make(), selected = [identifyRevisionChange(combined.differences[0]!)];
  assert.deepEqual(planApprovedRevision(combined, {...approve(combined,selected), verifiedSecondApproval:approve(combined).verifiedSecondApproval}),
    {ok:false,error:"REVISION_PRICE_REVIEW_REQUIRED"});
});

test("S1.41 even identical visible price rows cannot reuse an approval for a changed baseline",()=>{
  const old={...make(),baselineIdentity:"original conditions"};
  const now={...old,baselineIdentity:"new cancellation terms"};
  assert.deepEqual(planApprovedRevision(now,approve(old)),{ok:false,error:"REVISION_PREVIEW_STALE"});
});
