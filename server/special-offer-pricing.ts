// S1 SPO: special offers (SPO/EB) lower the hotel's net before markup and platform fee.
// Search, quote and booking all use these two pure functions, so the quoted total equals the booked total.
export interface SpecialOffer {
  id: string;
  type: string;
  /** Percent off the net; numeric columns arrive as a decimal string. 0 for an amount offer. */
  pct: number | string;
  /** S1-380: fixed amount off one room night, in the contract currency, instead of pct. */
  amount?: number | string | null;
  /** Offers of one group do not accumulate. No group: they all compete with each other. */
  combineGroup?: string | null;
  applyOrder?: number | string | null;
  /** Given only on a night where that offer is given too. */
  cascadesOn?: string | null;
  /** The offers applied together, in calculation order; set only when more than one applies. */
  stack?: SpecialOffer[];
  minNights: number | string;
  stayFrom: string | null;
  stayTo: string | null;
  saleFrom: string | null;
  saleTo: string | null;
  active: boolean;
  /** Linked rooms; empty or missing means every room of the hotel. */
  roomIds?: string[] | null;
  /** The only contract the offer prices; empty means every contract. */
  contractId?: string | null;
}

/** Ids of every offer applied, in calculation order. */
export const offerIds = (offer: SpecialOffer | null | undefined): string[] =>
  offer ? (offer.stack ?? [offer]).map(o => o.id) : [];

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Stay dates, check-out exclusive. */
function stayNights(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  const end = new Date(`${checkOut}T00:00:00Z`).getTime();
  for (let t = new Date(`${checkIn}T00:00:00Z`).getTime(); t < end; t += 86400000) out.push(isoDate(new Date(t)));
  return out;
}

function inWindow(date: string, from: string | null, to: string | null): boolean {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

// A group competes as one: offers without a group stay "best one only", as before.
const groupKey = (o: SpecialOffer) => o.combineGroup ?? (o.cascadesOn ? `cascade:${o.id}` : "");
/** Highest percent, then highest amount, ties to the lowest id. */
function bestOfGroup(group: SpecialOffer[]): SpecialOffer {
  return group.reduce((cur, o) => {
    const x = Number(o.amount ?? 0), y = Number(cur.amount ?? 0);
    if (x !== y && Number(o.pct) === Number(cur.pct)) return x > y ? o : cur;
    const a = Number(o.pct), b = Number(cur.pct);
    return a > b || (a === b && o.id < cur.id) ? o : cur;
  });
}
/** S1-380 calculation order: step, then percent before amount, then id. */
const byStep = (a: SpecialOffer, b: SpecialOffer) => Number(a.applyOrder ?? 0) - Number(b.applyOrder ?? 0)
  || Number(a.amount != null) - Number(b.amount != null) || (a.id < b.id ? -1 : 1);

/** The offers applying to this room and stay: the best of each group (highest percent, then amount, ties to the
 *  lowest id), in calculation order. The first one identifies the result; null when none applies. */
export function bestOffer(offers: readonly SpecialOffer[], roomId: string, checkIn: string, checkOut: string,
                          today: string, contractId?: string): SpecialOffer | null {
  const nights = stayNights(checkIn, checkOut);
  const eligible = offers.filter(o => {
    if (o.active === false) return false;
    if (o.contractId && o.contractId !== contractId) return false;
    if (!inWindow(today, o.saleFrom, o.saleTo)) return false;
    const roomIds = o.roomIds ?? [];
    if (roomIds.length && !roomIds.includes(roomId)) return false;
    if (nights.length < Number(o.minNights ?? 1)) return false;
    return nights.some(n => inWindow(n, o.stayFrom, o.stayTo));
  });
  const groups = new Map<string, SpecialOffer[]>();
  for (const o of eligible) groups.set(groupKey(o), [...(groups.get(groupKey(o)) ?? []), o]);
  const chosen = [...groups.values()].map(bestOfGroup);
  const based = chosen.filter(o => !o.cascadesOn).sort(byStep);
  const cascading = chosen.filter(o => o.cascadesOn && based.some(b => b.id === o.cascadesOn)).sort(byStep);
  const stack = [...based, ...cascading].sort((a, b) => Number(a.applyOrder ?? 0) - Number(b.applyOrder ?? 0));
  if (!stack.length) return null;
  return stack.length === 1 ? stack[0]! : { ...stack[0]!, stack };
}

/** One offer on one night; nights outside its stay window keep their net. */
function deduct(netMinor: number, date: string, offer: Pick<SpecialOffer, "pct" | "stayFrom" | "stayTo" | "amount">, minorUnits: number): number {
  if (!inWindow(date, offer.stayFrom, offer.stayTo)) return netMinor;
  if (offer.amount != null) return Math.max(0, netMinor - Math.round(Number(offer.amount) * 10 ** minorUnits));
  const pct = Number(offer.pct);
  if (!Number.isFinite(pct) || pct <= 0) return netMinor;
  return Math.max(0, Math.round((netMinor * (100 - pct)) / 100));
}

/** Discounted net of one night in minor units, each offer deducted from what the previous one left. */
export function applyOfferToNet(netMinor: number, date: string, offer: SpecialOffer | Pick<SpecialOffer, "pct" | "stayFrom" | "stayTo">,
                                minorUnits = 2): number {
  const stack = (offer as SpecialOffer).stack ?? [offer as SpecialOffer];
  const given = new Set<string>();
  return stack.reduce((net, o) => {
    if (o.cascadesOn && !given.has(o.cascadesOn)) return net;
    if (o.id && inWindow(date, o.stayFrom ?? null, o.stayTo ?? null)) given.add(o.id);
    return deduct(net, date, o, minorUnits);
  }, netMinor);
}
