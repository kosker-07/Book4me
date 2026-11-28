// S1-163 (S1.16, docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md): a package booking may only be sold when
// the passenger count of the selected flight equals the guests placed in the selected rooms exactly. A shortfall
// keeps the booking closed and names the unplaced passengers; an excess is refused with an explanatory error.
// Pure rule: no DB, no side effects. The package backend (FL1k) calls it once that flow exists.
export type PaxRoomCode = "OK" | "PASSENGERS_UNPLACED" | "GUESTS_EXCEED_PAX" | "INVALID";

export type PaxRoomMatch = { ok: boolean; code: PaxRoomCode; delta: number; message: string };

const count = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;

export function checkPaxRoomMatch(flightPax: unknown, roomGuests: unknown): PaxRoomMatch {
  const pax = count(flightPax), placed = count(roomGuests);
  if (pax === null || placed === null)
    return { ok: false, code: "INVALID", delta: 0, message: "Yolcu ve misafir sayıları negatif olmayan tam sayı olmalıdır." };
  if (pax === placed) return { ok: true, code: "OK", delta: 0, message: "" };
  if (pax > placed) {
    const delta = pax - placed;
    return { ok: false, code: "PASSENGERS_UNPLACED", delta, message: `${delta} yolcu yerleştirilmedi` };
  }
  const delta = placed - pax;
  return { ok: false, code: "GUESTS_EXCEED_PAX", delta, message: `Odalara uçuştaki yolcu sayısından ${delta} kişi fazla yerleştirildi` };
}
