// S1.41 §5: prepare exact nightly write intents for a verified explicit double-room rate.
// Deliberately does not write inventory, alter any booking or infer a tariff from another combination.
import type { RevisionPriceChange } from "./revision-approval";
import { contractOccupancyKey, parseOccupancyKey, type ParsedOccupancy } from "../occupancy-pricing";

export type RevisionInventoryNight = { contractId: string; ratePlanId: string; room: string; board: string;
  currency: string; date: string; price: string; occupancy: Readonly<Record<string, number>> | null };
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
  const exact = contractOccupancyKey(text);
  if (exact) return exact;
  if (/^(?:double|dbl)(?: room)?$/i.test(text)) return "dbl";
  if (/^(?:single|sgl|sng)(?: room)?$/i.test(text)) return "sgl";
  if (/^triple(?: room)?$/i.test(text)) return "pax3";
  if (/^(?:double\s*\+\s*extra bed|dbl\s*\+\s*exb)$/i.test(text)) return "dbl_exb";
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
    if (!priceKey || !exact || before.combination !== after.combination ||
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
      if (!occ || typeof occ.dbl !== "number" || !Number.isFinite(occ.dbl) ||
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
