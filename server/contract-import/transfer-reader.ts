// Reads a transfer contract workbook into raw route rows. Pure: no database, no AI.
// Reuses the zip walk and cell map from grid-reader.ts; only header detection is transfer-specific.
// The exact Excel template is TR1 QUESTION 10 (open), so the header aliases below are the only
// assumption: one row per (route, vehicle, window), matched by label, never by column position.
import { asDate, parseSheets, type GridWarning, type Sheet } from "./grid-reader";
import type { TransferRow } from "./transfer-plan";

export interface TransferGridPreview {
  rows: TransferRow[];
  skipped: { sheet: string; row: number; code: string; message: string }[];
  warnings: GridWarning[];
}

const HEADER_ALIASES: Record<keyof Omit<TransferRow, "sheet" | "row">, string[]> = {
  from: ["from", "from point", "pickup", "pickup point", "origin", "kalkis"],
  to: ["to", "to point", "dropoff", "drop off", "destination", "varis"],
  vehicle: ["vehicle", "vehicle type", "arac", "arac tipi", "arac turu"],
  capacity: ["capacity", "pax", "kapasite", "kisi"],
  price: ["price", "net price", "fiyat", "net fiyat"],
  currency: ["currency", "cur", "para birimi", "doviz"],
  validFrom: ["valid from", "from date", "valid_from", "gecerlilik baslangici"],
  validTo: ["valid to", "to date", "valid_to", "gecerlilik bitisi"]
};

const normalise = (label: string) => label
  .toLowerCase()
  .replace(/i̇/g, "i").replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g")
  .replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
  .replace(/[^a-z0-9]+/g, " ").trim();

/** Header row -> column map. A transfer sheet needs at least a from, a to and a price column. */
function headerColumns(sheet: Sheet): { row: number; cols: Map<keyof typeof HEADER_ALIASES, number> } | null {
  const rows = [...sheet.rows.keys()].sort((a, b) => a - b);
  for (const row of rows.slice(0, 20)) {
    const cells = sheet.rows.get(row);
    if (!cells) continue;
    const found = new Map<keyof typeof HEADER_ALIASES, number>();
    for (const [col, raw] of cells) {
      const label = normalise(raw);
      for (const field of Object.keys(HEADER_ALIASES) as (keyof typeof HEADER_ALIASES)[]) {
        if (!found.has(field) && HEADER_ALIASES[field].includes(label)) found.set(field, col);
      }
    }
    if (found.has("from") && found.has("to") && found.has("price")) return { row, cols: found };
  }
  return null;
}

const number = (raw: string): number | null => {
  const v = Number(raw.replace(",", "."));
  return Number.isFinite(v) ? v : null;
};

/** `file` must be a zip (OOXML). An empty upload is FILE_REQUIRED; anything else non-zip is INVALID_XLSX. */
export function readTransferGridPreview(file: Buffer): TransferGridPreview {
  if (!file || file.length === 0) throw new Error("FILE_REQUIRED");
  const skipped: TransferGridPreview["skipped"] = [];
  const rows: TransferRow[] = [];
  for (const sheet of parseSheets(file)) {
    const header = headerColumns(sheet);
    if (!header) {
      skipped.push({ sheet: sheet.name, row: 0, code: "NO_TRANSFER_HEADER", message: "Transfer başlık satırı bulunamadı" });
      continue;
    }
    const { row: headerRow, cols } = header;
    const read = (row: number, field: keyof typeof HEADER_ALIASES) => {
      const col = cols.get(field);
      return col === undefined ? "" : (sheet.rows.get(row)?.get(col) ?? "");
    };
    for (const row of [...sheet.rows.keys()].filter(r => r > headerRow).sort((a, b) => a - b)) {
      const cells = sheet.rows.get(row);
      if (!cells || ![...cells.values()].some(v => v.trim())) continue;
      const capacity = number(read(row, "capacity"));
      const price = number(read(row, "price"));
      rows.push({
        from: read(row, "from"), to: read(row, "to"), vehicle: read(row, "vehicle"),
        capacity: capacity ?? read(row, "capacity"), price: price ?? read(row, "price"),
        // Raw cell: the planner owns currency normalisation and never assumes EUR for a blank cell.
        currency: read(row, "currency"),
        validFrom: asDate(read(row, "validFrom")) ?? "",
        validTo: asDate(read(row, "validTo")) ?? "",
        sheet: sheet.name, row
      });
    }
  }
  return { rows, skipped, warnings: [] };
}
