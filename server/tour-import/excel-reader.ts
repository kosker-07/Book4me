// TOUR-1 (S1.29 §1, S1-301): Excel workbook reader for tour loading.
//
// One row is one tour with one price period, so the sheet stays flat enough for a DMC to fill in
// Excel without formulas. Rows are validated with the same parseTourInput the form uses, which is
// what keeps a bad row out of `tours` on confirm.
import { zipMember } from "../contract-import/excel-reader";
import { MAX_TOURS_PER_IMPORT, parseTourInput, type FieldErrors, type TourInput } from "../tours";

export type TourPreviewRow = { row: number; input: TourInput | null; errors: FieldErrors };

const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|apos);/g, (m) => ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" }[m] || m));
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1] ?? ""));

export const TOUR_COLUMNS: Record<string, string[]> = {
  name: ["name", "tour", "tur adı", "tur"],
  region: ["region", "bölge", "bolge"],
  kind: ["kind", "type", "tür", "tur tipi"],
  durationMinutes: ["duration minutes", "duration", "süre (dk)", "sure"],
  languages: ["languages", "diller", "dil"],
  minPax: ["min pax", "minimum pax", "min kişi"],
  maxPax: ["max pax", "maximum pax", "max kişi"],
  belowMinFeePercent: ["below min fee %", "below min fee", "below minimum fee", "below min fee percent", "min altı ücret %", "min alti ucret %"],
  from: ["from", "başlangıç", "baslangic"],
  to: ["to", "bitiş", "bitis"],
  currency: ["currency", "para birimi", "döviz"],
  adult: ["adult", "adult price", "yetişkin", "yetiskin"],
  infant: ["infant", "infant price", "bebek"]
};

/** Reads one row into the tour body shape. Flat rows carry one period and no pick-up/terms. */
export function rowToTour(cells: Record<string, string>) {
  const langs = (cells.languages || "").split(/[|,;/]+/).map((l) => l.trim()).filter(Boolean);
  const belowMinFeePercent = (cells.belowMinFeePercent ?? "").trim();
  return {
    name: cells.name ?? "", region: cells.region ?? "", kind: (cells.kind || "half_day").toLowerCase().replace(/\s+/g, "_"),
    durationMinutes: cells.durationMinutes ?? "", languages: langs,
    minPax: cells.minPax ?? "1", maxPax: cells.maxPax ?? "50",
    ...(belowMinFeePercent ? { belowMinFeePercent } : {}),
    periods: [{ from: excelDate(cells.from), to: excelDate(cells.to), currency: (cells.currency || "EUR").toUpperCase(), adult: cells.adult ?? "", infant: cells.infant ?? "0" }]
  };
}

/** Excel keeps dates as a day serial; convert one to YYYY-MM-DD and pass text through unchanged. */
function excelDate(value: string | undefined): string {
  const v = (value ?? "").trim();
  if (!/^\d+(?:\.\d+)?$/.test(v)) return v;
  const days = Math.floor(Number(v));
  if (!Number.isFinite(days) || days <= 0) return v;
  return new Date(Date.UTC(1899, 11, 30) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Excel keeps a percent-formatted cell as a fraction (15 % is 0.15); style indexes with a percent number format are collected here. */
function percentStyleIndexes(styles: Buffer | null): Set<number> {
  const indexes = new Set<number>();
  if (!styles) return indexes;
  const xml = styles.toString("utf8");
  const codes = new Map<number, string>();
  for (const m of xml.matchAll(/<numFmt\b[^>]*>/g)) {
    const id = Number(/\bnumFmtId="(\d+)"/.exec(m[0])?.[1]);
    if (Number.isFinite(id)) codes.set(id, decode(/\bformatCode="([^"]*)"/.exec(m[0])?.[1] ?? ""));
  }
  const cellXfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? "";
  let index = 0;
  for (const m of cellXfs.matchAll(/<xf\b[^>]*>/g)) {
    const id = Number(/\bnumFmtId="(\d+)"/.exec(m[0])?.[1] ?? 0);
    if (id === 9 || id === 10 || (codes.get(id) ?? "").includes("%")) indexes.add(index);
    index += 1;
  }
  return indexes;
}

export function readTourWorkbook(file: Buffer): { rows: TourPreviewRow[]; error?: string } {
  if (!file.length || file.length > 10 * 1024 * 1024) return { rows: [], error: "INVALID_XLSX" };
  if (file.subarray(0, 2).toString() !== "PK") return { rows: [], error: "INVALID_XLSX" };
  const sheet = zipMember(file, "xl/worksheets/sheet1.xml");
  if (!sheet) return { rows: [], error: "INVALID_XLSX" };
  const shared = zipMember(file, "xl/sharedStrings.xml");
  const strings = shared ? [...shared.toString().matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1] ?? "").join("")) : [];
  const raw = [...sheet.toString().matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)].map((m, i) => {
    const cells: Record<string, string> = {};
    const cellStyles: Record<string, number> = {};
    for (const c of (m[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = /\br="([A-Z]+)\d+"/.exec(c[1] ?? "")?.[1];
      if (!col) continue;
      const value = /<v>([\s\S]*?)<\/v>/.exec(c[2] || "")?.[1];
      cellStyles[col] = Number(/\bs="(\d+)"/.exec(c[1] ?? "")?.[1] ?? -1);
      cells[col] = /\bt="s"/.test(c[1] ?? "") ? strings[Number(value)] || ""
        : /\bt="inlineStr"/.test(c[1] ?? "") ? texts(c[2] || "").join("") : value || "";
    }
    return { row: Number(/\br="(\d+)"/.exec(m[1] ?? "")?.[1] || i + 1), cells, cellStyles };
  });
  const percentStyles = percentStyleIndexes(zipMember(file, "xl/styles.xml"));
  const header = raw[0];
  if (!header) return { rows: [], error: "UNSUPPORTED_FORMAT" };
  const cols: Record<string, string> = {};
  for (const [field, names] of Object.entries(TOUR_COLUMNS)) {
    const hit = Object.entries(header.cells).find(([, v]) => names.includes(v.trim().toLowerCase()));
    if (hit) cols[field] = hit[0];
  }
  if (!cols.name || !cols.adult) return { rows: [], error: "UNSUPPORTED_FORMAT" };
  const rows: TourPreviewRow[] = [];
  for (const r of raw.slice(1)) {
    if (!Object.values(r.cells).some(Boolean)) continue;
    const values: Record<string, string> = {};
    for (const [field, col] of Object.entries(cols)) {
      const value = String(r.cells[col] ?? "").trim();
      const percent = field === "belowMinFeePercent" && percentStyles.has(r.cellStyles[col] ?? 0) && /^\d+(?:\.\d+)?$/.test(value);
      values[field] = percent ? String(Math.round(Number(value) * 1e8) / 1e6) : value;
    }
    const parsed = parseTourInput(rowToTour(values));
    rows.push({ row: r.row, input: parsed.value ?? null, errors: parsed.fields });
  }
  if (!rows.length) return { rows: [], error: "NO_ROWS" };
  if (rows.length > MAX_TOURS_PER_IMPORT) return { rows: [], error: "TOO_MANY_ROWS" };
  return { rows };
}
