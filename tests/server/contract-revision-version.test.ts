import test from "node:test";
import assert from "node:assert/strict";
import { finalizeApprovedRevisionVersion, projectApprovedRevision } from "../../server/contract-import/revision-version";
import type { HotelPlan } from "../../server/contract-import/plan";
const old={room:"A",board:"AI",from:"2027-04-01",to:"2027-04-02",combination:"DOUBLE",amount:"1000.00",currency:"EUR",source:{sheet:"Old",cell:"B8"}};
const selected={rowId:"approved",before:old,after:{...old,amount:"1200.00",source:{sheet:"New",cell:"D8"}}};
const before:HotelPlan={name:"Example",region:"",concept:"AI",currency:"EUR",market:"",errors:[],warnings:[],validFrom:old.from,validTo:old.to,
  rooms:[{name:"A",description:"",dates:[old.from,old.to],prices:["1000.00","1000.00"],allotments:[4,4],releases:[3,3],minStays:[2,2],
    occupancy:[{dbl:1000,sgl:700},{dbl:1000,sgl:700}],occupancyPrices:[{dbl:1000,sgl:700}],capacity:null,max_text:null,
    priceCells:[{from:old.from,to:old.to,combination:{label:"DOUBLE"},amount:old.amount,currency:old.currency,source:old.source}]}]};
test("S1-448 old approved version remains intact; new history keeps the revised source",()=>{
  const after=projectApprovedRevision(before,[selected]);
  assert.deepEqual(after.rooms[0]!.prices,["1200.00","1200.00"]);
  assert.deepEqual(after.rooms[0]!.allotments,[4,4]);
  assert.deepEqual(after.rooms[0]!.occupancy,[{dbl:1200,sgl:700},{dbl:1200,sgl:700}]);
  assert.deepEqual(after.rooms[0]!.priceCells![0]!.source,{sheet:"New",cell:"D8"});
  assert.deepEqual(before.rooms[0]!.prices,["1000.00","1000.00"]);
  assert.deepEqual(before.rooms[0]!.priceCells![0]!.source,{sheet:"Old",cell:"B8"});
  assert.throws(()=>projectApprovedRevision(before,[selected,selected]),/REVISION_PREVIEW_STALE|REVISION_NIGHT_CHANGED/);
});
test("S1-448 archive must own original bytes and still map every rate plan before succeeding",async()=>{
  const data={reviewId:"review",ownerAgencyId:"owner",contractId:"contract",hotelId:"hotel",version:"expected",
    projected:projectApprovedRevision(before,[selected]),changes:[selected],priorImportId:"prior",ratePlanIds:["room"],updatedNights:2};
  const db = (counts:number[]) => ({
    query:async(sql:string,params:unknown[])=>{if(counts.length===2){assert.match(sql,/contract_import_originals/);assert.deepEqual(params.slice(0,4),["review","owner","contract","expected"]);}
      return {rowCount:counts.shift()??0};}
  }) as unknown as Parameters<typeof finalizeApprovedRevisionVersion>[0];
  assert.deepEqual(await finalizeApprovedRevisionVersion(db([1,1]),data),{versionId:"review"});
  await assert.rejects(finalizeApprovedRevisionVersion(db([0,1]),data),/REVISION_ARCHIVE_UNAVAILABLE/);
  await assert.rejects(finalizeApprovedRevisionVersion(db([1,0]),data),/REVISION_PREVIEW_STALE/);
});

test("S1-448 archived versions keep both adult and family changes on the same night without changing the base",()=>{
  const original=structuredClone(before);
  const r=original.rooms[0]!;
  const label="2 Adults + 1 Child (3-11.99) + 1 Infant (0-2)";
  const stable="contract_child_2_adl_2_chd_3_11_99_0_2_00_inf_1";
  const single={...old,combination:"SINGLE",amount:"700.00",source:{sheet:"Old",cell:"B9"}};
  const family={...old,combination:label,amount:"1400.00",source:{sheet:"Old",cell:"B10"}};
  r.occupancy=r.occupancy.map(o=>({...o,[stable]:1400}));
  r.priceCells!.push(...[single,family].map(x=>({from:x.from,to:x.to,combination:{label:x.combination},amount:x.amount,
    currency:x.currency,source:x.source})));
  const changes=[{rowId:"single",before:single,after:{...single,amount:"725.00",source:{sheet:"New",cell:"C9"}}},
    {rowId:"family",before:family,after:{...family,amount:"1450.00",source:{sheet:"New",cell:"C10"}}}];
  const projected=projectApprovedRevision(original,changes).rooms[0]!;
  assert.deepEqual(projected.prices,["1000.00","1000.00"]);
  assert.deepEqual(projected.occupancy,[{dbl:1000,sgl:725,[stable]:1450},{dbl:1000,sgl:725,[stable]:1450}]);
  assert.equal(original.rooms[0]!.priceCells![2]!.amount,"1400.00");
  assert.deepEqual(projected.priceCells![2]!.source,{sheet:"New",cell:"C10"});
});
