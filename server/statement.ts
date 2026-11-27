// S1.9 / S1-108: account statement (cari hesap ekstresi) rendering.
// The running balance is computed here from the ledger rows; the route owns the tenant scope,
// the downloads are audited there. Currency is never summed across: one statement per currency.
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join, resolve as pathResolve } from "node:path";
import { t, docLangOf } from "./documents-i18n";

const FONT_REGULAR = join(__dirname, "assets", "fonts", "DejaVuSans.ttf");
const FONT_BOLD = join(__dirname, "assets", "fonts", "DejaVuSans-Bold.ttf");

export interface StatementRow {
  id: string;
  date: string;
  ref: string;
  description: string;
  kind: string;
  currency: string;
  debit: string;
  credit: string;
  balance: string;
  reversesId: string | null;
}

export interface Statement {
  party: { id: string; name: string; type: string };
  currency: string;
  from: string | null;
  to: string | null;
  opening: string;
  movements: StatementRow[];
  closing: string;
}

const DESCRIPTION_KEYS: Record<string, string> = {
  booking: "statementDescBooking",
  reversal: "statementDescReversal",
  payment_in: "statementDescPaymentIn",
  payment_out: "statementDescPaymentOut",
};

/** What the statement prints in the description column. An explicit ledger description always wins. */
export function statementDescription(kind: string, description: string | null, bookingNo: string | null, lang: string): string {
  const L = (key: string) => t(docLangOf(lang), key);
  const text = description ? description.trim() : "";
  if (text) return bookingNo ? `${bookingNo} — ${text}` : text;
  const label = L(DESCRIPTION_KEYS[kind] ?? "statementDescEntry");
  return bookingNo ? `${bookingNo} — ${label}` : label;
}

/** Amount in the currency's own minor units, e.g. 110.25 KWD is 110250 (3 units), 1100 JPY is 1100 (0 units).
 *  The running balance never goes through a float: a two-decimal rendering of a three-decimal ledger is a mismatch. */
export function formatMinor(minor: bigint, units: number): string {
  const neg = minor < 0n, abs = neg ? -minor : minor;
  const digits = abs.toString().padStart(units + 1, "0");
  const whole = units > 0 ? digits.slice(0, -units) : digits;
  const frac = units > 0 ? "." + digits.slice(-units) : "";
  return (neg ? "-" : "") + whole + frac;
}

/** A4 is 595.28 pt wide with a 50 pt margin, so the content box ends at 545.28 pt.
 *  The Description column gives room to the three amount columns: a money amount is never shortened,
 *  and a nine-digit KWD balance (e.g. -123456789.123) needs ~81 pt at 9 pt bold. */
export const STATEMENT_PDF_COLUMNS: readonly { key: string; x: number; w: number }[] = [
  { key: "statementColDate", x: 50, w: 56 }, { key: "statementColRef", x: 112, w: 66 },
  { key: "statementColDesc", x: 184, w: 105 }, { key: "statementColDebit", x: 295, w: 78 },
  { key: "statementColCredit", x: 377, w: 78 }, { key: "statementColBalance", x: 459, w: 86 }
];

/** Fixed CSV contract (S1-109): one header line, these eight columns in this order, CRLF, UTF-8 BOM.
 *  The opening and closing rows carry the carried-in and carried-out totals for the page currency. */
export function renderStatementCsv(s: Statement): string {
  const head = ["Date", "Reference", "Description", "Kind", "Debit", "Credit", "Balance", "Currency"];
  const cell = (v: unknown) => {
    let text = v === null || v === undefined ? "" : String(v);
    if (!/^-?\d+(\.\d+)?$/.test(text) && /^[=+\-@\t\r]/.test(text)) text = "'" + text;   // no spreadsheet formulas, but a plain amount stays numeric
    return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const opening = ["", "", "Opening balance", "", "", "", s.opening, s.currency];
  const closing = ["", "", "Closing balance", "", "", "", s.closing, s.currency];
  const rows = [head, opening,
    ...s.movements.map(m => [m.date, m.ref, m.description, m.kind, m.debit, m.credit, m.balance, s.currency]),
    closing];
  return "\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function renderStatementPdf(s: Statement, issuedAt: Date, docLang?: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const lang = docLangOf(docLang);
    const L = (key: string, params?: Record<string, string>) => t(lang, key, params);
    const period = `${s.from ?? "—"} → ${s.to ?? "—"}`;
    // Keywords stays plain ASCII so the printed party, currency and period are verifiable in the file.
    const doc = new PDFDocument({
      size: "A4", margin: 50,
      info: {
        Title: L("statementPdfTitle"),
        Subject: L("statementPdfTitle"),
        Author: "BED4BOOK",
        Keywords: `BED4BOOK statement ${s.party.name} ${s.currency} ${period}`,
        CreationDate: issuedAt
      }
    });
    const chunks: Buffer[] = [];
    doc.on("data", c => chunks.push(c as Buffer));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("regular", FONT_REGULAR);
    doc.registerFont("bold", FONT_BOLD);
    const logoPath = pathResolve(process.cwd(), "web", "assets", "bed4book-logo.png");
    if (existsSync(logoPath)) {
      try { doc.image(logoPath, 50, 50, { width: 150 }); doc.y = 110; } catch { doc.y = 60; }
    } else doc.y = 60;

    doc.font("bold").fontSize(16).fillColor("#000000").text(L("statementPdfTitle"), 50, doc.y);
    doc.font("regular").fontSize(9).fillColor("#444444").text(L("headerLine"), 50);
    doc.moveDown(1);
    const meta: [string, string][] = [[L("statementParty"), s.party.name], [L("statementPeriod"), period],
      [L("statementCurrency"), s.currency], [L("seller"), "BED4BOOK"]];
    for (const [label, value] of meta) {
      const y = doc.y;
      doc.font("bold").fontSize(10).fillColor("#000000").text(label, 50, y, { width: 150 });
      doc.font("regular").fontSize(10).text(value, 210, y, { width: 335 });
      doc.y = Math.max(y + 14, doc.y);
    }
    doc.moveDown(1);

    const COLS = STATEMENT_PDF_COLUMNS.map(c => ({ k: L(c.key), x: c.x, w: c.w }));
    // Nothing wraps in a table cell (lineBreak: false), so text cells are cut to the cell width or they overrun.
    // Money is never cut: a shortened amount is a wrong amount, so only Ref (1) and Description (2) go through fit().
    const fit = (text: string, width: number) => {
      if (doc.widthOfString(text) <= width) return text;
      let cut = text;
      while (cut.length > 1 && doc.widthOfString(cut + "…") > width) cut = cut.slice(0, -1);
      return cut + "…";
    };
    const line = (cells: string[], bold: boolean) => {
      if (doc.y > 760) { doc.addPage(); headerRow(); }
      const y = doc.y;
      doc.font(bold ? "bold" : "regular").fontSize(9).fillColor("#000000");
      cells.forEach((c, i) => {
        const text = i === 1 || i === 2 ? fit(c, COLS[i]!.w) : c;
        doc.text(text, COLS[i]!.x, y, { width: COLS[i]!.w, align: i >= 3 ? "right" : "left", lineBreak: false });
      });
      doc.y = y + 13;
    };
    const headerRow = () => line(COLS.map(c => c.k), true);
    headerRow();
    line(["", "", L("statementOpening"), "", "", s.opening], true);
    for (const m of s.movements) line([m.date, m.ref, m.description, m.debit, m.credit, m.balance], false);
    line(["", "", L("statementClosing"), "", "", s.closing], true);

    doc.moveDown(2);
    doc.font("regular").fontSize(8).fillColor("#000000")
      .text(`${L("issued")}: ${issuedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`, 50)
      .text(L("footer"));
    doc.end();
  });
}
