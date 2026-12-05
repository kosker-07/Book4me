import type { ContractPriceCell } from "./grid-reader";
import type { HotelPlan } from "./plan";

export type ComparablePrice = { room: string; cell: ContractPriceCell };
export type PriceAnomaly = { hotelIndex: number; hotel: string; room: string; price: ContractPriceCell;
  reference: number; method: "approved" | "peers"; deviationPercent: number; examples: ComparablePrice[] };

const norm = (s: string) => s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const key = (c: ContractPriceCell) => JSON.stringify([c.from, c.to, c.currency, norm(c.combination.label)]);
// Compare peer rooms only when the workbook explicitly names the same category.
// Keep every qualifier except recognized view suffixes: Junior Suite, Family Suite,
// Deluxe, swim-up, private pool, etc. are not interchangeable.
const roomPeerKey = (room: string): string | null => {
  const name = norm(room);
  const category = name.replace(/(?:\s*[-–—,]\s*|\s+)\(?(?:garden|sea|pool|land|mountain|city|courtyard) view\)?$/, "");
  return /^(?:standard|superior|deluxe|economy|family|suite|junior suite|executive|villa|bungalow)(?:\s|$)/.test(category)
    ? category : null;
};
const valid = (c: ContractPriceCell) => Boolean(c?.source?.sheet && c?.source?.cell && c?.combination?.label &&
  c.from && c.to && /^[A-Z]{3}$/.test(c.currency) && Number.isFinite(Number(c.amount)) && Number(c.amount) > 0);
const median = (values: number[]) => {
  const v = [...values].sort((a,b) => a-b), n = v.length;
  return n % 2 ? v[(n-1)/2]! : (v[n/2-1]! + v[n/2]!) / 2;
};

// A review signal, not an inferred price. Exact label preserves the pricing basis and age band.
// Peer-only inference needs at least three different room types with mutually close prices.
export function detectPriceAnomalies(plans: HotelPlan[], previous: ReadonlyMap<number, ComparablePrice[]> = new Map()): PriceAnomaly[] {
  const out: PriceAnomaly[] = [];
  for (const [hotelIndex, hotel] of plans.entries()) {
    const groups = new Map<string, ComparablePrice[]>();
    const history = new Map<string, ComparablePrice[]>();
    for (const p of previous.get(hotelIndex) ?? []) {
      if (!valid(p.cell)) continue;
      const id = JSON.stringify([norm(p.room), key(p.cell)]);
      const values = history.get(id) ?? [];
      values.push(p); history.set(id, values);
    }
    for (const room of hotel.rooms) {
      for (const cell of room.priceCells ?? []) {
        if (!valid(cell) || cell.currency !== hotel.currency) continue;
        const id = key(cell), members = groups.get(id) ?? [];
        members.push({ room: room.name, cell }); groups.set(id, members);
      }
    }
    for (const members of groups.values()) {
      const byRoom = new Map<string, ComparablePrice[]>();
      for (const p of members) {
        const id = norm(p.room), cells = byRoom.get(id) ?? [];
        cells.push(p); byRoom.set(id, cells);
      }
      const stablePeers = [...byRoom.entries()].flatMap(([id, rows]) =>
        new Set(rows.map(r => Number(r.cell.amount))).size === 1 ? [[id, rows[0]!] as const] : []);
      const seen = new Set<string>();
      for (const item of members) {
        const price = Number(item.cell.amount), room = norm(item.room), id = JSON.stringify([room, item.cell.source.sheet, item.cell.source.cell, price]);
        if (seen.has(id)) continue;
        seen.add(id);
        let examples = history.get(JSON.stringify([room, key(item.cell)])) ?? [];
        let method: PriceAnomaly["method"] = "approved";
        if (examples.length === 0 || new Set(examples.map(r => Number(r.cell.amount))).size !== 1) {
          method = "peers";
          const peerKey = roomPeerKey(item.room);
          if (peerKey === null) continue;
          examples = stablePeers.filter(([id, r]) => id !== room && roomPeerKey(r.room) === peerKey).map(([,r]) => r);
          if (examples.length < 3) continue;
          const values = examples.map(r => Number(r.cell.amount));
          if (Math.max(...values) > Math.min(...values) * 1.5) continue;
        }
        const reference = median(examples.map(r => Number(r.cell.amount)));
        // Double cents represent both normal prices and a median ending in half a cent exactly.
        const priceInHalfCents = Math.round(price * 100) * 2;
        const referenceInHalfCents = Math.round(reference * 200);
        if (Math.abs(priceInHalfCents - referenceInHalfCents) * 10 < referenceInHalfCents) continue;
        out.push({ hotelIndex, hotel: hotel.name, room: item.room, price: item.cell, reference, method,
          deviationPercent: Math.round((price / reference - 1) * 10_000)/100, examples: examples.slice(0, 5) });
      }
    }
  }
  return out;
}
