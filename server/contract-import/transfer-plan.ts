// Turns transfer workbook rows into transfer contract plans. Pure: no database.
// A transfer product is a priced (route x vehicle type x validity window) tuple, so there is no
// nightly inventory and MAX_NIGHTS_PER_RANGE (plan.ts) must not be applied here.
import { currencyOf } from "./grid-reader";
import { MAX_ROWS_PER_IMPORT } from "./plan";
import { isCalendarDate } from "../validation";
import { CURRENCIES } from "../reference";

export interface TransferRow {
  from?: unknown; to?: unknown; vehicle?: unknown; capacity?: unknown; price?: unknown;
  currency?: unknown; validFrom?: unknown; validTo?: unknown; sheet?: string; row?: number;
}

export interface TransferPlannedProduct {
  from: string; to: string; vehicleType: string; capacity: number; priceMinor: number;
  priceBasis: "per_vehicle"; validFrom: string; validTo: string;
  importMeta: { source: "transfer_excel"; sheet: string; row: number };
}

export interface TransferPlan { currency: string; products: TransferPlannedProduct[] }

export interface TransferRowIssue { sheet: string; row: number; code: string; message: string }

export interface TransferPlanResult {
  contracts: TransferPlan[];
  /** Rows that never entered a plan. A route answers 201 with these listed, never with a bad row. */
  skipped: TransferRowIssue[];
  warnings: TransferRowIssue[];
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const integer = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : Number(text(v).replace(",", "."));
  return Number.isSafeInteger(n) ? n : null;
};
const money = (v: unknown, digits: number): number | null => {
  if (typeof v === "string" && !v.trim()) return null;
  if (v === null || v === undefined || typeof v === "object") return null;
  const n = typeof v === "number" ? v : Number(text(v).replace(",", "."));
  if (!Number.isFinite(n)) return null;
  const minor = Math.round(n * 10 ** digits);
  return Number.isSafeInteger(minor) ? minor : null;
};

/** A blank currency cell stays blank: never assume EUR for a transfer price. */
const transferCurrency = (raw: string) => (raw ? currencyOf(raw) : "");

/** Validates one row. Returns the planned product, or the reason it is skipped. */
function planRow(row: TransferRow): TransferPlannedProduct | { code: string; message: string } {
  const from = text(row.from), to = text(row.to), vehicleType = text(row.vehicle);
  if (!from) return { code: "FROM_REQUIRED", message: "Kalkış noktası boş" };
  if (!to) return { code: "TO_REQUIRED", message: "Varış noktası boş" };
  if (!vehicleType) return { code: "VEHICLE_REQUIRED", message: "Araç tipi boş" };
  const capacity = integer(row.capacity);
  if (capacity === null || capacity < 1 || capacity > 100) return { code: "CAPACITY_OUT_OF_RANGE", message: "Kapasite 1-100 aralığında olmalı" };
  const currency = transferCurrency(text(row.currency));
  const meta = CURRENCIES[currency];
  if (!meta) return { code: "INVALID_CURRENCY", message: "Para birimi desteklenmiyor" };
  const priceMinor = money(row.price, meta.minorUnits);
  if (priceMinor === null || priceMinor < 0) return { code: "INVALID_PRICE", message: "Fiyat negatif olamaz" };
  const validFrom = text(row.validFrom), validTo = text(row.validTo);
  if (!isCalendarDate(validFrom)) return { code: "INVALID_VALID_FROM", message: "Geçerlilik başlangıcı geçersiz" };
  if (!isCalendarDate(validTo)) return { code: "INVALID_VALID_TO", message: "Geçerlilik bitişi geçersiz" };
  if (validTo < validFrom) return { code: "INVALID_DATE_RANGE", message: "Bitiş, başlangıçtan önce olamaz" };
  return { from, to, vehicleType, capacity, priceMinor, priceBasis: "per_vehicle", validFrom, validTo,
    importMeta: { source: "transfer_excel", sheet: row.sheet ?? "", row: row.row ?? 0 } };
}

/** Groups valid rows into one contract per currency (one currency per contract, TR1 §2.1). */
export function planTransfers(rows: TransferRow[]): TransferPlanResult {
  const skipped: TransferRowIssue[] = [];
  const warnings: TransferRowIssue[] = [];
  if (rows.length > MAX_ROWS_PER_IMPORT) {
    skipped.push({ sheet: "", row: 0, code: "TOO_MANY_ROWS", message: `En fazla ${MAX_ROWS_PER_IMPORT} satır` });
    return { contracts: [], skipped, warnings };
  }
  const byCurrency = new Map<string, TransferPlan>();
  const seen = new Set<string>();
  for (const row of rows) {
    const planned = planRow(row);
    const sheet = row.sheet ?? "", line = row.row ?? 0;
    if ("code" in planned) {
      skipped.push({ sheet, row: line, code: planned.code, message: planned.message });
      continue;
    }
    const currency = transferCurrency(text(row.currency));
    // JSON keeps `|` inside a route name from colliding with the tuple separator.
    const key = JSON.stringify([currency, planned.from, planned.to, planned.vehicleType, planned.validFrom]);
    if (seen.has(key)) {
      skipped.push({ sheet, row: line, code: "DUPLICATE_ROUTE_ROW", message: "Aynı güzergâh ve başlangıç iki kez" });
      continue;
    }
    seen.add(key);
    let contract = byCurrency.get(currency);
    if (!contract) { contract = { currency, products: [] }; byCurrency.set(currency, contract); }
    contract.products.push(planned);
  }
  return { contracts: [...byCurrency.values()], skipped, warnings };
}

export const transferRowCount = (contracts: TransferPlan[]) =>
  contracts.reduce((n, c) => n + c.products.length, 0);
