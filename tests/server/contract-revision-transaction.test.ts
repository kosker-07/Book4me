import test from "node:test";
import assert from "node:assert/strict";
import { compareContractRevision, type RevisionRate } from "../../server/contract-import/revision-diff";
import { identifyRevisionChange, revisionPreviewVersion, revisionSelectionVersion } from "../../server/contract-import/revision-approval";
import { commitApprovedExcelPrices } from "../../server/contract-import/revision-transaction";
const a: RevisionRate = {room:"A",board:"AI",from:"2027-04-01",to:"2027-04-02",combination:"DOUBLE",amount:"1000.00",
  currency:"EUR",source:{sheet:"Rates",cell:"B8"}};
const b={...a,amount:"1200.00",source:{sheet:"Revised",cell:"D8"}};
const snapshot={contractId:"contract",workbookHash:"file",differences:compareContractRevision([a],[b]),unresolvedCount:0};
const version=revisionPreviewVersion(snapshot), selected=snapshot.differences.map(identifyRevisionChange);
const scope={ownerAgencyId:"owner",contractId:"contract",actorId:"reviewer"};
const approval={approve:true,contractId:"contract",previewVersion:version,selectedRowIds:selected};
const inventory=["2027-04-01","2027-04-02"].map(date=>({
  contractId:"contract",ratePlanId:"one-rate-plan",date,room:"A",board:"AI",currency:"EUR",price:"1000.00",occupancy:{dbl:1000,sgl:800},
}));
function f(rowCount=2, archiveId="saved-version", hasSecond=true){
  const steps:string[] = [];
  const deps={
    transaction: async <T>(fn:(tx:{query:(sql:string,args:unknown[])=>Promise<{rowCount:number}>})=>Promise<T>)=>{
      steps.push("start");
      try {
        const result=await fn({query:async(sql,args)=>{
          steps.push("write");
          assert.match(sql,/cp\.contract_id = \$1 AND h\.owner_agency_id = \$2/);
          assert.match(sql,/d\.price = request\.expected_price/);
          assert.doesNotMatch(sql,/UPDATE\s+(?:bookings|rooms)|SET\s+(?:allotment|reserved)/i);
          assert.deepEqual(args.slice(0,2),["contract","owner"]);
          const data=JSON.parse(String(args[2]));
          assert.deepEqual(data.map((n:{next_occupancy:unknown})=>n.next_occupancy),[{dbl:1200,sgl:800},{dbl:1200,sgl:800}]);
          return {rowCount};
        }});
        steps.push("commit"); return result;
      }catch(e){steps.push("rollback");throw e;}
    },
    loadAuthorizedSnapshot:async()=>({snapshot,inventory,effectiveFrom:"2027-04-01",
      separatelyApprovedVersion:hasSecond?revisionSelectionVersion(snapshot,selected):undefined}),
    archiveAndAudit:async(_tx:unknown,data:{scope:unknown;changes:readonly {before:RevisionRate;after:RevisionRate}[]})=>{
      steps.push("archive");
      assert.deepEqual(data.scope,scope);
      assert.deepEqual(data.changes.map(c=>[c.before.source,c.after.source]),[[a.source,b.source]]);
      return {versionId:archiveId};
    },
  };
  return {deps, steps};
}
test("S1-434 exact approved nights and audit history commit together",async()=>{
  const {deps,steps}=f();
  assert.deepEqual(await commitApprovedExcelPrices(deps,scope,approval),{updatedNights:2,versionId:"saved-version"});
  assert.deepEqual(steps,["start","write","archive","commit"]);
});
test("S1-438 no updates before separate approval; no transaction on rejection",async()=>{
  const x=f(2,"saved-version",false);
  await assert.rejects(commitApprovedExcelPrices(x.deps,scope,{...approval,approve:false}),/REVISION_APPROVAL_REQUIRED/);
  assert.deepEqual(x.steps,[]);
  await assert.rejects(commitApprovedExcelPrices(x.deps,scope,approval),/REVISION_PRICE_REVIEW_REQUIRED/);
  assert.deepEqual(x.steps,["start","rollback"]);
});
test("S1-448 competing live change or failed archival rolls back rather than partially updating",async()=>{
  const stale=f(1);
  await assert.rejects(commitApprovedExcelPrices(stale.deps,scope,approval),/REVISION_NIGHT_CHANGED/);
  assert.deepEqual(stale.steps,["start","write","rollback"]);
  const archive=f(2,"");
  await assert.rejects(commitApprovedExcelPrices(archive.deps,scope,approval),/REVISION_ARCHIVE_UNAVAILABLE/);
  assert.deepEqual(archive.steps,["start","write","archive","rollback"]);
});
