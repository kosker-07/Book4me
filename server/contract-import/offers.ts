// S1-380 (#1581): the contract's discount conditions. Only what the pricing engine checks (stay dates, sale
// dates, minimum nights, combination) becomes a rule; every other condition stays a note shown in the preview.
// A condition is never guessed: a table row whose dates do not parse is "missing". Pure: no database.

export type OfferRule = {
  type: "early_booking" | "long_stay" | "discount";
  pct: number;
  minNights: number;
  /** Null: the contract states no period of its own, so the contract's validity applies. */
  stayFrom: string | null; stayTo: string | null; saleFrom: string | null; saleTo: string | null;
  combineGroup: string;
  applyOrder: number;
  /** Turbo Bonus: calculated on top of the early booking discount and not given without it. */
  onEarlyBooking: boolean;
  sheet: string; row: number;
};
export type OfferNoteReason = "NOT_CHECKED" | "MISSING_DATES" | "PAYMENT_CONDITION_NOT_CHECKED"
  | "CHECK_IN_PERIOD_NOT_CHECKED" | "NO_EARLY_BOOKING";
export type OfferNote = { sheet: string; row: number; text: string; reason: OfferNoteReason };

type Rows = ReadonlyMap<number, ReadonlyMap<number, string>>;
type Section = "early_booking" | "long_stay" | "turbo" | "other";

/** Section headings of the table layout; only the first three kinds can become rules. */
const HEADING = /^(early booking|long stay promotion|turbo bonus|day promotion|age promotion|honeymoon promotion|group promotion|free of charge|kickback)\s*;?$/i;
const sectionOf = (title: string): Section => /^early/i.test(title) ? "early_booking"
  : /^long stay/i.test(title) ? "long_stay" : /^turbo/i.test(title) ? "turbo" : "other";

/** An Excel date serial between 2000 and 2099; anything else is not a date. */
function serialDate(raw: string | undefined): string | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 36526 || n > 73050) return null;
  return new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10);
}
/** A table percentage is stored as a fraction (0.2 = 20 %). */
function fraction(raw: string | undefined): number | null {
  const n = Number(raw);
  return n > 0 && n < 1 ? Math.round(n * 1e6) / 1e4 : null;
}

export function readOffers(sheet: string, rows: Rows): { rules: OfferRule[]; notes: OfferNote[] } {
  const rules: OfferRule[] = [], notes: OfferNote[] = [];
  const turbos: { row: number; title: string; cells: ReadonlyMap<number, string> }[] = [];
  let section: Section | null = null, title = "";
  for (const [row, cells] of [...rows].sort((a, b) => a[0] - b[0])) {
    const values = [...cells].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
    const text = values.join(" ").replace(/\s+/g, " ").trim();
    const heading = HEADING.exec((cells.get(1) ?? "").trim());
    // A data row may repeat a heading in its first cell (merged cells); a heading row has no numbers.
    if (heading && !values.some(v => Number(v) > 0)) { section = sectionOf(heading[1]!); title = heading[1]!; continue; }

    // Sentence layout: "LONG STAY DISCOUNT (LSD) : % 5 LSD will be applied for min. 14 nights ..."
    if (/(LONG STAY|HONEYMOON|EXPEDIENT) DISCOUNT\s*\(/i.test(text)) {
      const tiers = /LONG STAY DISCOUNT/i.test(text)
        ? [...text.matchAll(/%\s*(\d{1,2}(?:\.\d+)?)\s*LSD will be applied for min\.?\s*(\d{1,3})\s*nights/gi)] : [];
      for (const [, pct, nights] of tiers) {
        rules.push({ type: "long_stay", pct: Number(pct), minNights: Number(nights), stayFrom: null, stayTo: null,
          saleFrom: null, saleTo: null, combineGroup: "other", applyOrder: 2, onEarlyBooking: false, sheet, row });
      }
      if (!tiers.length) notes.push({ sheet, row, text, reason: "NOT_CHECKED" });
      continue;
    }

    // Table layout: data rows start with the booking period in column 1 or 2.
    if (!section || !(Number(cells.get(1)) > 1000 || Number(cells.get(2)) > 1000)) continue;
    const label = `${title}: ${text}`;
    if (section === "other") { notes.push({ sheet, row, text: label, reason: "NOT_CHECKED" }); continue; }
    if (section === "turbo") { turbos.push({ row, title, cells }); continue; }
    const [saleFrom, saleTo, stayFrom, stayTo] = [1, 2, 3, 4].map(c => serialDate(cells.get(c)));
    const pct = fraction(cells.get(5));
    const minNights = section === "long_stay" ? Number(cells.get(6)) : 1;
    if (!saleFrom || !saleTo || !stayFrom || !stayTo || saleFrom > saleTo || stayFrom > stayTo) {
      notes.push({ sheet, row, text: label, reason: "MISSING_DATES" });
      continue;
    }
    if (pct === null || !Number.isInteger(minNights) || minNights < 1) { notes.push({ sheet, row, text: label, reason: "NOT_CHECKED" }); continue; }
    const early = section === "early_booking";
    // The prepayment that goes with an early booking discount cannot be checked by the price path: note only.
    if (early && Number(cells.get(10)) > 0) { notes.push({ sheet, row, text: label, reason: "PAYMENT_CONDITION_NOT_CHECKED" }); continue; }
    rules.push({ type: early ? "early_booking" : "long_stay", pct, minNights, stayFrom, stayTo, saleFrom, saleTo,
      combineGroup: early ? "eb" : "long_stay", applyOrder: early ? 1 : 2, onEarlyBooking: false, sheet, row });
  }

  const early = rules.filter(r => r.type === "early_booking");
  for (const { row, title: name, cells } of turbos) {
    const text = `${name}: ${[...cells.values()].join(" ")}`;
    const [saleFrom, saleTo, from, to] = [1, 2, 3, 4].map(c => serialDate(cells.get(c)));
    const pct = fraction(cells.get(5));
    const base = early.length === 1 ? early[0]! : null;
    const reason: OfferNoteReason | null = !saleFrom || !saleTo || !from || !to ? "MISSING_DATES"
      : !base ? "NO_EARLY_BOOKING" : pct === null ? "NOT_CHECKED"
      // The engine checks stay nights, not the check-in day: only a period that excludes nothing is safe.
      : from > base.stayFrom! || to < base.stayTo! ? "CHECK_IN_PERIOD_NOT_CHECKED" : null;
    if (reason) { notes.push({ sheet, row, text, reason }); continue; }
    rules.push({ type: "discount", pct: pct!, minNights: 1, stayFrom: base!.stayFrom, stayTo: base!.stayTo, saleFrom: saleFrom!,
      saleTo: saleTo!, combineGroup: "turbo", applyOrder: 2, onEarlyBooking: true, sheet, row });
  }
  return { rules, notes };
}
