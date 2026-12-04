// S1.41 §5: prepare exact nightly write intents for a verified explicit double-room rate.
// Deliberately does not write inventory, alter any booking or infer a tariff from another combination.
import type { RevisionPriceChange } from "./revision-approval";
import type { RevisionRate } from "./revision-diff";
import { contractOccupancyKey, parseOccupancyKey, type ParsedOccupancy } from "../occupancy-pricing";

export type RevisionInventoryNight = { contractId: string; ratePlanId: string; room: string; board: string;
  currency: string; date: string; price: string; occupancy: Readonly<Record<string, number>> | null;
  sourceRates?: readonly RevisionRate[] };
type NightlyPrice = { ratePlanId: string; date: string; expectedPrice: string;
  expectedOccupancy: Readonly<Record<string, number>>; nextPrice: string; nextOccupancy: Record<string, number> };
type NightlyFailure = "REVISION_UNSUPPORTED_RATE" | "REVISION_NIGHT_CHANGED" | "REVISION_INVALID_PERIOD";

const iso = /^\d{4}-\d{2}-\d{2}$/;
const day = (date: string) => {
  if (!iso.test(date)) return NaN;
  const time = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? time : NaN;
};
const dayMs = 86_400_000;
const unit = (s: string): bigint | null => {
  const v = /^(\d{1,14})(?:\.(\d{1,2}))?$/.exec(s);
  return v ? BigInt(v[1]!) * 100n + BigInt((v[2] ?? "").padEnd(2, "0")) : null;
};
const canonical = (n: bigint) => String(n / 100n) + "." + String(n % 100n).padStart(2, "0");
export function revisionOccupancyKey(label: string): string | null {
  const text = label.normalize("NFKC").trim().replace(/\s+/g," ");
  if (/^(?:IN DBL PP|PER PERSON IN (?:DBL|DOUBLE)(?: ROOM)?)$/i.test(text)) return "pp_dbl";
  const explicitUnit=/^UNIT\s*\(\s*(UP TO\s+)?([2-9]|1[0-4])\s*PAX\s*\)$/i.exec(text);
  if(explicitUnit)return explicitUnit[1] ? "unit_up_to_"+explicitUnit[2]+"_pax" : "unit"+explicitUnit[2];
  const exact = contractOccupancyKey(text);
  if (exact) return exact;
  if (/^(?:double|dbl)(?: room)?$/i.test(text)) return "dbl";
  if (/^(?:single|sgl|sng)(?: room)?$/i.test(text)) return "sgl";
  if (/^triple(?: room)?$/i.test(text)) return "pax3";
  if (/^(?:double|dbl)\s*\+\s*(?:extra\s+bed|exb|ex\.?\s*bed)$/i.test(text)) return "dbl_exb";
  const pax = /^([3-9]|1[0-4])\s*(?:pax|ad|adl|adults?)$/i.exec(text);
  return pax ? "pax" + pax[1] : null;
}

function overlap(a: ParsedOccupancy, b: ParsedOccupancy) {
  if (a.adults !== b.adults || a.children !== b.children) return false;
  if (a.children === 0) return true;
  const bands = (p: ParsedOccupancy) => p.ranges.length === 1
    ? Array.from({length:p.children},()=>p.ranges[0]!) : p.ranges;
  const left=bands(a),right=bands(b),match=new Array<number>(right.length).fill(-1);
  const find = (i:number, seen:Set<number>):boolean => {
    for (let j=0;j<right.length;j++) {
      if (seen.has(j) || Math.ceil(Math.max(left[i]![0],right[j]![0])) > Math.floor(Math.min(left[i]![1],right[j]![1]))) continue;
      seen.add(j);
      if (match[j] === -1 || find(match[j]!,seen)) { match[j]=i; return true; }
    }
    return false;
  };
  return left.every((_,i)=>find(i,new Set()));
}

const driven = (key:string) => key === "pp_dbl" || /^unit(?:\d{1,2}|_up_to_\d{1,2}_pax)$/.test(key);
const compareValue = (value:unknown, expected:bigint) => typeof value==="number" && Number.isFinite(value) && unit(String(value))===expected;
function provenDrivenRate(row:RevisionInventoryNight, before:RevisionRate, priceKey:string, oldAmount:bigint, newAmount:bigint):
  {columns:Record<string,number>;price:string} | null {
  const occ=row.occupancy;
  if(!occ||!row.sourceRates)return null;
  const candidates=row.sourceRates.filter(c=>c.from<=row.date&&row.date<=c.to);
  const matches=(c:RevisionRate)=>c.room===before.room&&c.board===before.board&&c.from===before.from&&c.to===before.to&&
    c.combination===before.combination&&c.currency===before.currency&&unit(c.amount)===oldAmount&&
    c.source.sheet===before.source.sheet&&c.source.cell===before.source.cell;
  if(candidates.filter(matches).length!==1)return null;
  const rest=candidates.filter(c=>!matches(c)).map(value=>({value,key:revisionOccupancyKey(value.combination)}));
  if(priceKey==="pp_dbl"){
    // Older approved "IN DBL PP" workbooks retain an inert display key.
    // Preserve that exact key and require an independently verified double rate before changing it.
    const legacy=before.combination.trim().replace(/\s+/g," ").toUpperCase()==="IN DBL PP" && "in_dbl_pp" in occ;
    if(legacy && "pp_dbl" in occ)return null;
    const personKey=legacy?"in_dbl_pp":"pp_dbl";
    if(rest.some(c=>!c.key || driven(c.key)) || ["pax2","room","unit2"].some(k=>k in occ) ||
      !compareValue(occ[personKey],oldAmount))return null;
    const explicitDouble=rest.filter(c=>c.key==="dbl");
    if(explicitDouble.length){
      const literal=explicitDouble[0]!, base=unit(literal.value.amount);
      if(explicitDouble.length!==1||base===null||literal.value.currency!==before.currency||
          !compareValue(occ.dbl,base)||unit(row.price)!==base)return null;
      // The independently-priced double remains the sell rate. Only its separately listed per-person cell changes.
      return {columns:{[personKey]:Number(newAmount)/100},price:row.price};
    }
    if(legacy||!compareValue(occ.dbl,oldAmount*2n)||unit(row.price)!==oldAmount*2n ||
        !Number.isSafeInteger(Number(newAmount*2n)))return null;
    return {columns:{pp_dbl:Number(newAmount)/100,dbl:Number(newAmount*2n)/100},price:canonical(newAmount*2n)};
  }
  const cap=/^unit_up_to_(\d{1,2})_pax$/.exec(priceKey);
  const count=Number(cap?.[1] ?? priceKey.slice(4));
  if(unit(row.price)!==oldAmount || rest.some(({key:k})=>{
    if(!k||driven(k)||k==="dbl")return true; // another base source or unclassified source is not a proof
    const p=parseOccupancyKey(k);
    return !p || (!p.children && (p.adults===2 || (cap ? p.adults<=count : p.adults===count)));
  }))return null;
  const keys=cap ? Array.from({length:count},(_,n)=>"pax"+(n+1)) : [priceKey,"pax"+count];
  if(cap && priceKey in occ)keys.push(priceKey);
  if("dbl" in occ){
    if(!cap && count!==2)return null;
    keys.push("dbl");
  }
  if(keys.some(k=>!compareValue(occ[k],oldAmount)))return null;
  const independentAdult=Object.keys(occ).some(k=>{
    if(keys.includes(k))return false;
    const parsed=parseOccupancyKey(k);
    if(parsed&&parsed.children===0){
      const source=rest.filter(c=>c.key===k&&c.value.currency===before.currency);
      const amount=source.length===1?unit(source[0]!.value.amount):null;
      return amount===null||!compareValue(occ[k],amount);
    }
    return /^(?:unit|pp_|room)/i.test(k);
  });
  if(independentAdult)return null;
  return {columns:Object.fromEntries(keys.map(k=>[k,Number(newAmount)/100])),price:canonical(newAmount)};
}

const baseAliases = /^(?:pp_dbl|room|pax2|unit(?:_?2))$/i;
const key = (room: string, board: string, currency: string, date: string) => JSON.stringify([room, board, currency, date]);

export function prepareRevisionNightlyPrices(contractId: string, notBefore: string, changes: readonly RevisionPriceChange[],
  inventory: readonly RevisionInventoryNight[]): {ok: true; updates: NightlyPrice[]} | {ok: false; error: NightlyFailure} {
  const bound = day(notBefore);
  if (!Number.isFinite(bound) || changes.length === 0) return {ok: false, error: "REVISION_INVALID_PERIOD"};
  const selected = new Map<string, RevisionInventoryNight[]>();
  for (const n of inventory) {
    if (n.contractId !== contractId) continue;
    const k = key(n.room, n.board, n.currency, n.date);
    const matches = selected.get(k) ?? [];
    matches.push(n); selected.set(k, matches);
  }
  const touched = new Set<string>(), byNight = new Map<string,NightlyPrice>();
  for (const {before, after} of changes) {
    const oldPrice = unit(before.amount), newPrice = unit(after.amount);
    const priceKey = revisionOccupancyKey(before.combination);
    const exact = priceKey && parseOccupancyKey(priceKey);
    if (!priceKey || (!exact && !driven(priceKey)) || before.combination !== after.combination ||
      before.room !== after.room || before.board !== after.board || before.currency !== after.currency ||
      before.from !== after.from || before.to !== after.to || oldPrice === null || newPrice === null ||
      oldPrice <= 0n || newPrice <= 0n || !Number.isSafeInteger(Number(newPrice)))
      return {ok: false, error: "REVISION_UNSUPPORTED_RATE"};
    const start = day(before.from), end = day(before.to);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < bound || end < start || (end-start)/dayMs + 1 > 731)
      return {ok: false, error: "REVISION_INVALID_PERIOD"};
    for (let t = start; t <= end; t += dayMs) {
      const date = new Date(t).toISOString().slice(0, 10);
      const rows = selected.get(key(before.room, before.board, before.currency, date));
      if (rows?.length !== 1) return {ok: false, error: "REVISION_NIGHT_CHANGED"};
      const row = rows[0]!, occ = row.occupancy, identity = JSON.stringify([row.ratePlanId,date]);
      const touch = JSON.stringify([row.ratePlanId,date,priceKey]);
      if(priceKey && driven(priceKey)){
        const shaped=provenDrivenRate(row,before,priceKey,oldPrice,newPrice);
        if(!shaped||!occ)return {ok:false,error:"REVISION_UNSUPPORTED_RATE"};
        const keys=Object.keys(shaped.columns).map(k=>JSON.stringify([row.ratePlanId,date,k]));
        if(keys.some(k=>touched.has(k)))return {ok:false,error:"REVISION_NIGHT_CHANGED"};
        for(const k of keys)touched.add(k);
        const merged=byNight.get(identity);
        byNight.set(identity,{ratePlanId:row.ratePlanId,date,expectedPrice:row.price,expectedOccupancy:{...occ},
          nextPrice:shaped.price,nextOccupancy:{...(merged?.nextOccupancy??occ),...shaped.columns}});
        continue;
      }
      if (!occ || !exact || typeof occ.dbl !== "number" || !Number.isFinite(occ.dbl) ||
          (priceKey==="dbl" && Object.keys(occ).some(k => baseAliases.test(k)))) return {ok:false,error:"REVISION_UNSUPPORTED_RATE"};
      if (Object.keys(occ).some(k=>{
        const p = k===priceKey ? null : parseOccupancyKey(k);
        return p && overlap(exact,p);
      })) return {ok:false,error:"REVISION_UNSUPPORTED_RATE"};
      if (touched.has(touch) || unit(row.price) !== unit(String(occ.dbl)) || typeof occ[priceKey] !== "number" || unit(String(occ[priceKey])) !== oldPrice)
        return {ok:false,error:"REVISION_NIGHT_CHANGED"};
      touched.add(touch);
      const update=byNight.get(identity)??{ratePlanId:row.ratePlanId,date,expectedPrice:row.price,expectedOccupancy:{...occ},
        nextPrice:row.price,nextOccupancy:{...occ}};
      if(priceKey==="dbl")update.nextPrice=canonical(newPrice);
      update.nextOccupancy[priceKey]=Number(newPrice)/100;
      byNight.set(identity,update);
    }
  }
  return {ok:true,updates:[...byNight.values()]};
}
