// REP-EXPORT-1 (#888, S1.11) — one export layer for every report and list.
// The route computes its rows exactly once with the same scope as the JSON response; this module only
// serialises them. CSV stays data-only so the machine contract of `/api/reports/sales.csv` does not change;
// XLSX and PDF carry a visible header block. Every export appends one `export.downloaded` audit row.
import type { Response } from "express";
import { crc32 } from "node:zlib";
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pool } from "./db";
import { audit, AuthedRequest, httpError } from "./http";

export type ExportFormat = "csv" | "xlsx" | "pdf";
const FORMATS: readonly string[] = ["csv", "xlsx", "pdf"];

/** `?format=` value, or null when the caller asked for JSON. Unknown values are refused, never silently CSV. */
export function exportFormat(q: Record<string, unknown>): ExportFormat | null {
  if (q.format === undefined) return null;
  const f = typeof q.format === "string" ? q.format.trim().toLowerCase() : "";
  if (!FORMATS.includes(f)) throw httpError(400, "INVALID_EXPORT_FORMAT");
  return f as ExportFormat;
}

/** Filters minus the export switch, for the provenance header and the audit `after`. */
export function exportFilters(q: Record<string, unknown>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(q)) {
    if (k === "format" || typeof v !== "string" || !v) continue;
    out[k] = v;
  }
  return out;
}

/** Hard row cap for one export. A longer result is refused with 413, never cut into a file that looks complete. */
export const EXPORT_MAX_ROWS = 5000;
let rowCap: number | null = null;
/** Cap in force. Routes read it per request so a test can prove the wiring without seeding 5,001 rows. */
export function exportRowCap(): number { return rowCap ?? EXPORT_MAX_ROWS; }
export function setExportRowCap(value: number | null): void { rowCap = value; }
export function assertExportSize(rows: unknown[]): void {
  if (rows.length > exportRowCap()) throw httpError(413, "EXPORT_TOO_LARGE");
}

/** Header value for the filters: RFC 9110 forbids CR/LF and non-ASCII in a field value, so JSON goes in base64url. */
export function exportFiltersHeader(filters: Record<string, string>): string {
  return Buffer.from(JSON.stringify(filters), "utf8").toString("base64url");
}

const NUMERIC = /^[+-]?\d+(\.\d+)?$/;
const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (!NUMERIC.test(s) && /^[=+\-@\t\r]/.test(s)) s = "'" + s;   // no spreadsheet formulas from data
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function csvBody(columns: string[], rows: any[]): Buffer {
  const body = [columns.join(","), ...rows.map(r => columns.map(c => csvCell(r[c])).join(","))].join("\r\n") + "\r\n";
  return Buffer.from("\uFEFF" + body, "utf8");
}

const xml = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const columnName = (i: number) => {
  let name = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
};

/** Stored (uncompressed) ZIP. The readers in this repo walk local headers, and Excel accepts stored parts. */
function zipStore(entries: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8");
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);                      // stored
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc32(e.data) >>> 0, 14);
    local.writeUInt32LE(e.data.length, 18);
    local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    locals.push(local, e.data);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc32(e.data) >>> 0, 16);
    central.writeUInt32LE(e.data.length, 20);
    central.writeUInt32LE(e.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length + e.data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

function xlsxBody(name: string, columns: string[], rows: any[], meta: { filters: Record<string, string>; user: string; createdAt: Date }): Buffer {
  const lines: string[] = [];
  let r = 1;
  const rowsOut: string[] = [];
  rowsOut.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>${xml(name)}</t></is></c></row>`); r++;
  const filterText = Object.entries(meta.filters).map(([k, v]) => `${k}=${v}`).join("; ");
  for (const [label, value] of [["Filters", filterText || "none"], ["Created at", meta.createdAt.toISOString()], ["User", meta.user]] as const) {
    rowsOut.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>${xml(label)}</t></is></c><c r="B${r}" t="inlineStr"><is><t>${xml(value)}</t></is></c></row>`);
    r++;
  }
  r++; // blank line
  rowsOut.push(`<row r="${r}">${columns.map((c, i) => `<c r="${columnName(i)}${r}" t="inlineStr"><is><t>${xml(c)}</t></is></c>`).join("")}</row>`);
  r++;
  for (const row of rows) {
    rowsOut.push(`<row r="${r}">${columns.map((c, i) => `<c r="${columnName(i)}${r}" t="inlineStr"><is><t>${xml(row[c])}</t></is></c>`).join("")}</row>`);
    r++;
  }
  lines.push(rowsOut.join(""));
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${lines.join("")}</sheetData></worksheet>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(name).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
  return zipStore([
    { name: "[Content_Types].xml", data: Buffer.from(contentTypes) },
    { name: "_rels/.rels", data: Buffer.from(rels) },
    { name: "xl/workbook.xml", data: Buffer.from(workbook) },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(workbookRels) },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.from(sheet) }
  ]);
}

const FONT_REGULAR = join(__dirname, "assets", "fonts", "DejaVuSans.ttf");
const FONT_BOLD = join(__dirname, "assets", "fonts", "DejaVuSans-Bold.ttf");

function pdfBody(name: string, columns: string[], rows: any[], meta: { filters: Record<string, string>; user: string; createdAt: Date }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36,
      info: { Title: name, Author: "BED4BOOK", CreationDate: meta.createdAt } });
    const chunks: Buffer[] = [];
    doc.on("data", c => chunks.push(Buffer.from(c)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    if (existsSync(FONT_REGULAR)) doc.font(FONT_REGULAR); else doc.font("Helvetica");
    const filterText = Object.entries(meta.filters).map(([k, v]) => `${k}=${v}`).join("; ") || "none";
    doc.fontSize(14).text(name);
    doc.moveDown(0.3).fontSize(8).text(`Filters: ${filterText}   Created at: ${meta.createdAt.toISOString()}   User: ${meta.user}`);
    doc.moveDown(0.6);
    const width = doc.page.width - 72, colWidth = Math.max(30, width / Math.max(1, columns.length));
    const line = (cells: unknown[], bold = false) => {
      const y = doc.y, size = Math.min(7, Math.max(4, 7 - Math.floor(columns.length / 4)));
      doc.fontSize(size).font(bold && existsSync(FONT_BOLD) ? FONT_BOLD : existsSync(FONT_REGULAR) ? FONT_REGULAR : "Helvetica");
      cells.forEach((cell, i) => doc.text(csvCell(cell), 36 + i * colWidth, y, { width: colWidth - 2, lineBreak: false, ellipsis: true }));
      doc.font(existsSync(FONT_REGULAR) ? FONT_REGULAR : "Helvetica");
      doc.y = y + size + 3;
      if (doc.y > doc.page.height - 50) doc.addPage();
    };
    line(columns, true);
    for (const row of rows) line(columns.map(c => row[c]));
    doc.end();
  });
}

export interface ExportSpec {
  /** Human name in the header block and the `X-Export-Name` header. */
  name: string;
  /** `entity_type` of the audit row (route family). Defaults to `name`. */
  entityType?: string;
  columns: string[];
  rows: any[];
  format: ExportFormat;
  filters?: Record<string, string>;
}

/** Serialise one export exactly once. Both the screen download and the assistant file call this. */
export async function renderExport(spec: ExportSpec, userId: string): Promise<{ body: Buffer; createdAt: Date; user: string }> {
  const createdAt = new Date(), filters = spec.filters ?? {};
  const user = (await pool.query("SELECT email FROM users WHERE id = $1", [userId])).rows[0]?.email ?? "";
  const body = spec.format === "csv" ? csvBody(spec.columns, spec.rows)
    : spec.format === "xlsx" ? xlsxBody(spec.name, spec.columns, spec.rows, { filters, user, createdAt })
    : await pdfBody(spec.name, spec.columns, spec.rows, { filters, user, createdAt });
  return { body, createdAt, user };
}

/** One `export.downloaded` row for every download, screen or assistant. */
export async function auditExport(auth: { sub: string; agencyId?: string | null }, spec: ExportSpec, user: string): Promise<void> {
  await audit(pool, auth.sub, auth.agencyId ?? null, "export.downloaded", spec.entityType ?? spec.name, spec.name, {
    after: { format: spec.format, user_email: user, filters: spec.filters ?? {} }
  });
}

/** Serialise once, set provenance headers, append the audit row. The caller has already applied its own scope. */
export async function exportRows(req: AuthedRequest, res: Response, spec: ExportSpec): Promise<void> {
  assertExportSize(spec.rows);
  const { body, createdAt, user } = await renderExport(spec, req.auth!.sub);
  await auditExport(req.auth!, spec, user);
  const filename = `bed4book-${spec.name}.${spec.format}`;
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("X-Export-Name", spec.name);
  res.setHeader("X-Export-Filters", exportFiltersHeader(spec.filters ?? {}));
  res.setHeader("X-Export-Filters-Encoding", "base64url-json");
  res.setHeader("X-Export-User", user);
  res.setHeader("X-Export-Created-At", createdAt.toISOString());
  if (spec.format === "csv") res.type("text/csv; charset=utf-8").send(body);
  else if (spec.format === "xlsx") res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").send(body);
  else res.type("application/pdf").send(body);
}
