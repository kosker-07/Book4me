import test from "node:test";
import assert from "node:assert/strict";
import { prepareRevisionNightlyPrices, type RevisionInventoryNight } from "../../server/contract-import/revision-nightly";
import type { RevisionPriceChange } from "../../server/contract-import/revision-approval";
const row = { room:"A", board:"AI", currency:"EUR", from:"2027-04-01", to:"2027-04-02", combination:"DOUBLE", amount:"1000.00", source:{sheet:"Rates",cell:"B8"} };
const chosen: RevisionPriceChange = {rowId:"first",before:row,after:{...row,amount:"1200.01"}};
const night = (date: string, extra: Partial<RevisionInventoryNight> = {}): RevisionInventoryNight =>
  ({contractId:"contract",ratePlanId:"plan-A",room:"A",board:"AI",currency:"EUR",date,price:"1000.00",
    occupancy:{dbl:1000,sgl:800,pax3:1400},...extra});
const start="2027-04-01", next="2027-04-02";
test("S1.41 approved double price changes only exact dated rows and leaves other room combinations unchanged",()=>{
  const input=[night(start),night(next),night("2027-04-03"),night(start,{contractId:"other"}),night(next,{room:"B",ratePlanId:"plan-B"})];
  const plan=prepareRevisionNightlyPrices("contract",start,[chosen],input);
  assert.deepEqual(plan,{ok:true,updates:[start,next].map(date=>({ratePlanId:"plan-A",date,expectedPrice:"1000.00",
    expectedOccupancy:{dbl:1000,sgl:800,pax3:1400},nextPrice:"1200.01",nextOccupancy:{dbl:1200.01,sgl:800,pax3:1400}}))});
  assert.equal(input[0]?.price,"1000.00");
  assert.equal(input[0]?.occupancy?.dbl,1000);
});
test("S1.41 no partial changes when another date is missing, edited or points to multiple rate plans",()=>{
  for(const input of [[night(start)],[night(start),night(next,{price:"1001.00"})],
    [night(start),night(next,{occupancy:{dbl:1001}})],[night(start),night(next),night(next,{ratePlanId:"duplicate"})]])
    assert.deepEqual(prepareRevisionNightlyPrices("contract",start,[chosen],input),{ok:false,error:"REVISION_NIGHT_CHANGED"});
});
test("S1.41 unsupported alternative occupancy prices must follow their own approved path",()=>{
  for(const n of [night(next,{occupancy:{dbl:1000,pp_dbl:500}}),night(next,{occupancy:{dbl:1000,pax2:1000}}),night(next,{occupancy:null})])
    assert.deepEqual(prepareRevisionNightlyPrices("contract",start,[chosen],[night(start),n]),{ok:false,error:"REVISION_UNSUPPORTED_RATE"});
  const perPerson={...chosen,before:{...row,combination:"IN DBL PP"},after:{...chosen.after,combination:"IN DBL PP"}};
  assert.deepEqual(prepareRevisionNightlyPrices("contract",start,[perPerson],[night(start),night(next)]),{ok:false,error:"REVISION_UNSUPPORTED_RATE"});
});
test("S1.41 existing past and invalid calendar dates are not backfilled by approval",()=>{
  assert.deepEqual(prepareRevisionNightlyPrices("contract",next,[chosen],[night(start),night(next)]),{ok:false,error:"REVISION_INVALID_PERIOD"});
  const invalid={...chosen,before:{...row,from:"2027-02-31"},after:{...chosen.after,from:"2027-02-31"}};
  assert.deepEqual(prepareRevisionNightlyPrices("contract","2027-01-01",[invalid],[]),{ok:false,error:"REVISION_INVALID_PERIOD"});
});
