import { ratePlanTermsText } from "./rate-plan-terms";
import { formatMinor } from "./pricing";
// BED4BOOK PDF voucher (Technical Specification §4.4).
// Contains: booking number, hotel, stay dates, room/board, guest and operation notes.
// No personal names, phone numbers or titles of company staff appear on the voucher.
// J22: voucher fixed texts are printed in the agency's document language (docLang).
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join, resolve as pathResolve } from "node:path";
import { t, docLangOf } from "./documents-i18n";

const FONT_REGULAR = join(__dirname, "assets", "fonts", "DejaVuSans.ttf");
const FONT_BOLD = join(__dirname, "assets", "fonts", "DejaVuSans-Bold.ttf");

export interface VoucherData {
  bookingNo: string;
  status: string;
  hotelName: string;
  hotelLocation: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  roomName: string;
  board: string;
  rooms: number;
  roomOccupancies: { adults: number; children: number; childAges: number[] }[] | null;
  cancellationPolicy?: unknown;
  paymentTerms?: unknown;
  guestName: string;
  adults: number | null;
  children: number | null;
  childAges: number[] | null;
  nationality: string | null;
  operationNote: string | null;
  agencyName: string;
  /** S1-354: event supplement lines shown by name on voucher and proforma. */
  eventSupplementTotalMinor?: number | null;
  eventSupplements?: Array<{ supplementId: string; name: string; amount: number }> | null;
  /** Ours (B4B-...) and the buyer's own reference. The supplier's reference never reaches this PDF. */
  clientReference?: string | null;
  customerReference?: string | null;
  issuedAt: Date;
  /** Document language (en/tr/ar/ru). Defaults to "en". */
  docLang?: string;
  /** Contract currency minor units (2 for EUR/USD, 0 for JPY, 3 for KWD). */
  minorUnits: number;
}

const trDate = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y}`; };

export function renderVoucher(v: VoucherData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const lang = docLangOf(v.docLang);
    const L = (key: string, params?: Record<string, string>) => t(lang, key, params);

    const doc = new PDFDocument({
      size: "A4", margin: 50,
      info: {
        Title: L("pdfTitleVoucher", { no: v.bookingNo }),
        Subject: L("pdfSubjectVoucher", { no: v.bookingNo }),
        Author: "BED4BOOK",
        Keywords: `BED4BOOK voucher ${v.bookingNo}`,
        CreationDate: v.issuedAt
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
      try { doc.image(logoPath, 50, 50, { width: 150 }); doc.y = 110; }
      catch (error) { console.warn("BED4BOOK PDF logo unavailable:", error); doc.font("bold").fontSize(26).fillColor("#000000").text("BED4BOOK"); }
    } else {
      console.warn("BED4BOOK PDF logo missing:", logoPath);
      doc.font("bold").fontSize(26).fillColor("#000000").text("BED4BOOK");
    }
    doc.font("regular").fontSize(10).text(L("headerLine"));
    doc.moveDown(1.5);
    doc.font("bold").fontSize(16).text(L("docTitleVoucher"));
    doc.moveDown(0.8);

    const occupancy = v.adults == null ? "—"
      : `${v.adults} ${L("adult")}` + (v.children ? `, ${v.children} ${L("child")} (${(v.childAges || []).join(", ")})` : "");
    const rows: [string, string][] = [
      [L("bookingNo"), v.bookingNo],
      [L("status"), v.status === "approved" ? L("statusApproved") : v.status],
      [L("hotel"), v.hotelName],
      [L("location"), v.hotelLocation],
      [L("checkIn"), trDate(v.checkIn)],
      [L("checkOut"), trDate(v.checkOut)],
      [L("nights"), String(v.nights)],
      [L("room"), `${v.roomName} × ${v.rooms}`],
      [L("board"), v.board],
      [L("cancellation"), ratePlanTermsText(v.cancellationPolicy, v.paymentTerms)],
      [L("guest"), v.guestName],
      [L("occupancy"), occupancy],
      [L("perRoom"), v.roomOccupancies?.map((r, i) => {
        const roomLabel = L("roomNo", { n: String(i + 1) });
        return `${roomLabel}: ${r.adults} ${L("adult")}, ${r.children} ${L("child")}${r.children ? ` (${r.childAges.join(", ")})` : ""}`;
      }).join("\n") || "Eski rezervasyon / Legacy booking"],
      [L("nationality"), v.nationality || "—"],
      [L("agency"), v.agencyName],
      [L("operationNote"), v.operationNote || "—"]
    ];
    if (v.clientReference) rows.splice(1, 0, [L("clientReference"), v.clientReference]);
    if (v.customerReference) rows.splice(v.clientReference ? 2 : 1, 0, [L("customerReference"), v.customerReference]);
    for (const [label, value] of rows) {
      const y = doc.y;
      doc.font("bold").fontSize(10).text(label, 50, y, { width: 190 });
      const labelBottom = doc.y;
      doc.font("regular").fontSize(10).text(value, 250, y, { width: 295 });
      doc.y = Math.max(labelBottom, doc.y) + 6;
    }

    // S1-354: event supplement lines shown by name
    if (v.eventSupplements && v.eventSupplements.length > 0) {
      doc.moveDown(1);
      doc.font("bold").fontSize(10).text(L("eventSupplements"), 50);
      doc.moveDown(0.5);
      for (const s of v.eventSupplements) {
        doc.font("regular").fontSize(10).text(`${s.name} — ${formatMinor(s.amount, v.minorUnits)}`, 50);
        doc.moveDown(0.4);
      }
      if (v.eventSupplementTotalMinor != null) {
        doc.font("bold").fontSize(10).text(L("eventSupplementTotal"), 50);
        doc.font("regular").fontSize(10).text(formatMinor(v.eventSupplementTotalMinor, v.minorUnits), 250);
        doc.moveDown(0.5);
      }
    }

    doc.moveDown(2);
    doc.font("regular").fontSize(8).fillColor("#000000")
      .text(`${L("issued")}: ${v.issuedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`, 50)
      .text("BED4BOOK · www.bed4book.com · founder@bed4book.com");
    doc.end();
  });
}
