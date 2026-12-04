// S1.41 §5: prepare exact nightly write intents for a verified explicit double-room rate.
// Deliberately does not write inventory, alter any booking or infer a tariff from another combination.
import type { RevisionPriceChange } from "./revision-approval";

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
const double = /^(?:double|dbl)(?: room)?$/i;
const otherBase = /^(?:pp_dbl|room|pax2|unit(?:_?2))$/i;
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
  const touched = new Set<string>(), updates: NightlyPrice[] = [];
  for (const {before, after} of changes) {
    const oldPrice = unit(before.amount), newPrice = unit(after.amount);
    if (!double.test(before.combination.trim()) || before.combination !== after.combination ||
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
      const row = rows[0]!, occ = row.occupancy, touch = JSON.stringify([row.ratePlanId,date]);
      if (!occ || typeof occ.dbl !== "number" || !Number.isFinite(occ.dbl) ||
          Object.keys(occ).some(k => otherBase.test(k))) return {ok: false, error: "REVISION_UNSUPPORTED_RATE"};
      if (touched.has(touch) || unit(row.price) !== oldPrice || unit(String(occ.dbl)) !== oldPrice)
        return {ok: false, error: "REVISION_NIGHT_CHANGED"};
      touched.add(touch);
      updates.push({ratePlanId:row.ratePlanId,date,expectedPrice:row.price,expectedOccupancy:{...occ},
        nextPrice:canonical(newPrice),nextOccupancy:{...occ,dbl:Number(newPrice)/100}});
    }
  }
  return {ok:true,updates};
}
