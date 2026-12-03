// S1 SPO: special offers (SPO/EB) lower the hotel's net before markup and platform fee.
// Search, quote and booking all use these two pure functions, so the quoted total equals the booked total.
export interface SpecialOffer {
  id: string;
  type: string;
  /** Percent off the net; numeric columns arrive as a decimal string. */
  pct?: number | string | null;
  /** Fixed amount off the net in minor units; mutually exclusive with pct. */
  amount?: number | string | null;
  /** Whether the offer can be combined with other offers. */
  combinable: boolean | null;
  minNights: number | string;
  stayFrom: string | null;
  stayTo: string | null;
  saleFrom: string | null;
  saleTo: string | null;
  active: boolean;
  /** Linked rooms; empty or missing means every room of the hotel. */
  roomIds?: string[] | null;
}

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

/** Total savings of one offer across all stay nights, in minor units. */
function offerSavings(o: SpecialOffer, nightPrices: readonly number[], nights: readonly string[]): number {
  let total = 0;
  for (let i = 0; i < nights.length; i++) {
    const net = nightPrices[i]!;
    const discounted = applyOfferToNet(net, nights[i]!, o);
    total += net - discounted;
  }
  return total;
}

/** The eligible offer with the highest actual savings for this room and stay; ties go to the lowest id. Null when none applies. */
export function bestOffer(offers: readonly SpecialOffer[], roomId: string, checkIn: string, checkOut: string,
                          today: string, nightPrices: number[]): SpecialOffer | null {
  const nights = stayNights(checkIn, checkOut);
  const eligible = offers.filter(o => {
    if (o.active === false) return false;
    if (!inWindow(today, o.saleFrom, o.saleTo)) return false;
    const roomIds = o.roomIds ?? [];
    if (roomIds.length && !roomIds.includes(roomId)) return false;
    if (nights.length < Number(o.minNights ?? 1)) return false;
    return nights.some(n => inWindow(n, o.stayFrom, o.stayTo));
  });
  const best = eligible.reduce<SpecialOffer | null>((cur, o) => {
    if (!cur) return o;
    const a = offerSavings(o, nightPrices, nights);
    const b = offerSavings(cur, nightPrices, nights);
    return a > b || (a === b && o.id < cur.id) ? o : cur;
  }, null);
  return best;
}

/** Discounted net of one night in minor units; nights outside stay_from..stay_to keep their net. */
export function applyOfferToNet(netMinor: number, date: string, offer: Pick<SpecialOffer, "pct" | "amount" | "stayFrom" | "stayTo">): number {
  if (!inWindow(date, offer.stayFrom, offer.stayTo)) return netMinor;
  const pct = Number(offer.pct ?? 0);
  if (Number.isFinite(pct) && pct > 0) {
    return Math.max(0, Math.round((netMinor * (100 - pct)) / 100));
  }
  const amount = Number(offer.amount ?? 0);
  if (Number.isFinite(amount) && amount > 0) {
    return Math.max(0, netMinor - amount);
  }
  return netMinor;
}
