import test from "node:test";
import assert from "node:assert/strict";
import { prepareRevisionNightlyPrices, type RevisionInventoryNight } from "../../server/contract-import/revision-nightly";
import type { RevisionPriceChange } from "../../server/contract-import/revision-approval";
const row = { room:"A", board:"AI", currency:"EUR", from:"2027-04-01", to:"2027-04-02", combination:"DOUBLE", amount:"1000.00", source:{sheet:"Rates",cell:"B8"} };
const chosen: RevisionPriceChange = {rowId:"first",before:row,after:{...row,amount:"1200.01"}};
const night = (date: string, extra: Partial<RevisionInventoryNight> = {}): RevisionInventoryNight =>
  ({contractId:"contract",ratePlanId:"plan-A",room:"A",board:"AI",currency:"EUR",date,price:"1000.00",
    occupancy:{dbl:1000,sgl:800,pax3:1400},...extra});
import { contractOccupancyKey, priceForOccupancy } from "../../server/occupancy-pricing";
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

test("S1.41 single, triple and explicit family prices share the exact same night without altering the double base",()=>{
  const label="2 Adults + 1 Child (3-11.99) + 1 Infant (0-2)";
  const familyKey=contractOccupancyKey(label);assert.ok(familyKey);
  const rates={dbl:1000,sgl:800,pax3:1400,[familyKey]:1500};
  const change=(combination:string,old:string,value:string):RevisionPriceChange=>({
    rowId:combination,before:{...row,combination,amount:old},after:{...row,combination,amount:value},
  });
  const computed=prepareRevisionNightlyPrices("contract",start,[
    change("SINGLE","800.00","810.00"),change("3 ADL","1400.00","1420.00"),change(label,"1500.00","1550.00"),
  ],[night(start,{occupancy:rates}),night(next,{occupancy:rates})]);
  assert.equal(computed.ok,true);
  if(!computed.ok)return;
  assert.equal(computed.updates.length,2);
  for(const d of computed.updates){
    assert.equal(d.nextPrice,"1000.00");
    assert.deepEqual(d.nextOccupancy,{dbl:1000,sgl:810,pax3:1420,[familyKey]:1550});
    assert.equal(priceForOccupancy(d.nextOccupancy,2,[11,1]),1550);
    assert.equal(priceForOccupancy(d.nextOccupancy,2,[12,1]),null);
  }
  assert.equal(rates[familyKey],1500);
});
test("S1.41 overlap in unordered child and infant age bands requires manual reconciliation",()=>{
  const label="2 Adults + 1 Child (3-11.99) + 1 Infant (0-2)";
  const conflicting="2 Adults + 1 Infant (0-1) + 1 Child (7-12)";
  const familyKey=contractOccupancyKey(label), sibling=contractOccupancyKey(conflicting);
  assert.ok(familyKey&&sibling);
  const c={rowId:"family",before:{...row,combination:label,amount:"1100.00"},after:{...row,combination:label,amount:"1200.00"}};
  const occ={dbl:1000,[familyKey]:1100,[sibling]:1100};
  assert.deepEqual(prepareRevisionNightlyPrices("contract",start,[c],[night(start,{occupancy:occ}),night(next,{occupancy:occ})]),
    {ok:false,error:"REVISION_UNSUPPORTED_RATE"});
});

test("S1.41 a per-person double updates both dependent prices only with an exact, exclusive Excel source",()=>{
  const pp={...row,combination:"PER PERSON IN DBL",amount:"500.00"}, after={...pp,amount:"550.50"};
  const c={rowId:"per-person",before:pp,after};
  const occ={pp_dbl:500,dbl:1000,sgl:700}, common={occupancy:occ,sourceRates:[pp,{...row,combination:"SINGLE",amount:"700.00"}]};
  const result=prepareRevisionNightlyPrices("contract",start,[c],[night(start,common),night(next,common)]);
  assert.equal(result.ok,true);
  if(result.ok)for(const d of result.updates){
    assert.equal(d.nextPrice,"1101.00");assert.deepEqual(d.nextOccupancy,{pp_dbl:550.5,dbl:1101,sgl:700});
  }
  const independent={...common,sourceRates:[pp,row]};
  const isolated=prepareRevisionNightlyPrices("contract",start,[c],[night(start,independent),night(next,independent)]);
  assert.equal(isolated.ok,true);
  if(isolated.ok)assert.deepEqual(isolated.updates.map(d=>[d.nextPrice,d.nextOccupancy.pp_dbl,d.nextOccupancy.dbl]),
    [["1000.00",550.5,1000],["1000.00",550.5,1000]]);
  assert.deepEqual(prepareRevisionNightlyPrices("contract",start,[c],[night(start,common),
    night(next,{...common,sourceRates:[pp,{...row,amount:"999.00"}]})]),{ok:false,error:"REVISION_UNSUPPORTED_RATE"});
});
test("S1.41 fixed whole-unit prices update only their proven unit and adult keys",()=>{
  const r={...row,combination:"UNIT (4 PAX)",amount:"1000.00"}, c={rowId:"unit",before:r,after:{...r,amount:"1125.00"}};
  const smaller={...row,combination:"3 ADL",amount:"800.00"};
  const common={occupancy:{unit4:1000,pax4:1000,pax3:800},sourceRates:[r,smaller]};
  const out=prepareRevisionNightlyPrices("contract",start,[c],[night(start,common),night(next,common)]);
  assert.equal(out.ok,true);if(out.ok)assert.deepEqual(out.updates.map(n=>n.nextOccupancy),[{unit4:1125,pax4:1125,pax3:800},{unit4:1125,pax4:1125,pax3:800}]);
  const competitor={...row,combination:"4 ADL",amount:"1000.00"};
  assert.deepEqual(prepareRevisionNightlyPrices("contract",start,[c],[night(start,common),night(next,{...common,sourceRates:[r,competitor]})]),{ok:false,error:"REVISION_UNSUPPORTED_RATE"});
});
test("S1.41 capped units preserve the number of supported occupancies without multiplying a whole-unit price",()=>{
  const r={...row,combination:"UNIT (UP TO 3 PAX)",amount:"1000.00"}, c={rowId:"cap",before:r,after:{...r,amount:"1100.50"}};
  const common={occupancy:{unit_up_to_3_pax:1000,pax1:1000,pax2:1000,pax3:1000,dbl:1000},sourceRates:[r]};
  const out=prepareRevisionNightlyPrices("contract",start,[c],[night(start,common),night(next,common)]);
  assert.equal(out.ok,true);
  if(out.ok)for(const n of out.updates){
    assert.equal(n.nextPrice,"1100.50");
    assert.deepEqual(n.nextOccupancy,{unit_up_to_3_pax:1100.5,pax1:1100.5,pax2:1100.5,pax3:1100.5,dbl:1100.5});
    assert.equal(priceForOccupancy(n.nextOccupancy,4,[]),null);
  }
});

test("S1.41 historical IN DBL PP keys update only the source value; an unrelated double still sells at the original amount",()=>{
  const pp={...row,combination:"IN DBL PP",amount:"400.00"}, c={rowId:"legacy",before:pp,after:{...pp,amount:"440.00"}};
  const base={occupancy:{in_dbl_pp:400,dbl:1000},sourceRates:[pp,row]};
  const out=prepareRevisionNightlyPrices("contract",start,[c],[night(start,base),night(next,base)]);
  assert.equal(out.ok,true);if(out.ok)for(const d of out.updates){
    assert.equal(d.nextPrice,"1000.00");
    assert.deepEqual(d.nextOccupancy,{in_dbl_pp:440,dbl:1000});
    assert.equal(priceForOccupancy(d.nextOccupancy,2,[]),1000);
  }
  for(const other of [{...base,sourceRates:[pp]},{...base,occupancy:{...base.occupancy,pp_dbl:400}}])
    assert.deepEqual(prepareRevisionNightlyPrices("contract",start,[c],[night(start,other),night(next,other)]),
      {ok:false,error:"REVISION_UNSUPPORTED_RATE"});
});

test("S1.41 a separately priced Dbl+Ex.Bed remains unchanged when revising the whole two-person unit",()=>{
  const unit={...row,combination:"Unit (2 pax)",amount:"1000.00"};
  const extra={...row,combination:"Dbl+Ex.Bed",amount:"1330.00",source:{sheet:"Rates",cell:"B9"}};
  const selected={rowId:"unit",before:unit,after:{...unit,amount:"1100.00"}};
  const exact={occupancy:{unit2:1000,pax2:1000,dbl:1000,dbl_exb:1330},sourceRates:[unit,extra]};
  const result=prepareRevisionNightlyPrices("contract",start,[selected],[night(start,exact),night(next,exact)]);
  assert.equal(result.ok,true);
  if(result.ok)for(const d of result.updates)assert.deepEqual(d.nextOccupancy,{unit2:1100,pax2:1100,dbl:1100,dbl_exb:1330});
});
