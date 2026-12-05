import { ratePlanTermsText } from "./rate-plan-terms";
import { formatMinor } from "./pricing";
// Proforma PDF. Informational pre-payment document — NOT a tax invoice or e-invoice.
// Amounts come only from the booking's immutable price snapshot; nothing is re-priced or re-converted.
// J22: proforma fixed texts are printed in the agency's document language (docLang).
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { join, resolve as pathResolve } from "node:path";
import { t, docLangOf } from "./documents-i18n";

const FONT_REGULAR = join(__dirname, "assets", "fonts", "DejaVuSans.ttf");
const FONT_BOLD = join(__dirname, "assets", "fonts", "DejaVuSans-Bold.ttf");

export interface ProformaData {
  number: string;
  version: number;
  supersedesNumber: string | null;
  issuedAt: Date;
  sellerLegalName: string;
  sellerAddress?: string;
  sellerTaxOffice?: string;
  sellerTaxNumber?: string;
  sellerPhone?: string;
  sellerEmail?: string;
  bookingNo: string;
  bookingStatus: string;
  agencyName: string;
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
  guests: { name: string; type: string; age: number | null; nationality: string }[];
  /** Kept for callers; never printed: the contract code is the seller DMC's own label and the proforma is the buyer's document. */
  contractCode: string;
  contractCurrency: string;
  contractAmount: string;
  paymentCurrency: string;
  paymentAmount: string;
  /** Present when the payment currency differs from the contract currency. */
  fx: { contractEurPerUnit: string; paymentEurPerUnit: string; source: string | null; validAt: string | null } | null;
  /** Document language (en/tr/ar/ru). Defaults to "en". */
  docLang?: string;
  /** Contract currency minor units (2 for EUR/USD, 0 for JPY, 3 for KWD). */
  minorUnits: number;
  /** S1-354: event supplement lines shown by name on proforma. */
  eventSupplementTotalMinor?: number | null;
  eventSupplements?: Array<{ supplementId: string; name: string; amount: number }> | null;
}

const trDate = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}.${m}.${y}`; };

export function renderProforma(p: ProformaData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const lang = docLangOf(p.docLang);
    const L = (key: string, params?: Record<string, string>) => t(lang, key, params);

    const doc = new PDFDocument({
      size: "A4", margin: 50,
      info: { Title: L("pdfTitleProforma", { no: p.number }), Subject: L("pdfSubjectProforma", { no: p.number, bookingNo: p.bookingNo }),
              Author: "BED4BOOK", Keywords: `BED4BOOK proforma ${p.number} ${p.bookingNo}`, CreationDate: p.issuedAt }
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
    doc.moveDown(1.2);
    doc.font("bold").fontSize(16).text(L("docTitleProforma"));
    doc.font("bold").fontSize(10).text(L("notTaxInvoice"));
    doc.moveDown(0.8);

    const statusLabel = p.bookingStatus === "approved" ? L("statusApproved") : p.bookingStatus;
    const rows: [string, string][] = [
      [L("proformaNo"), `${p.number}${p.version > 1 ? `  (${L("proformaVersion", { v: String(p.version) })}${p.supersedesNumber ? L("proformaReplaces", { no: p.supersedesNumber }) : ""})` : ""}`],
      [L("issued"), `${trDate(p.issuedAt.toISOString())} ${p.issuedAt.toISOString().slice(11, 16)} UTC`],
      [L("seller"), p.sellerLegalName],
      ...(p.sellerAddress ? [[L("sellerAddress"), p.sellerAddress] as [string,string]] : []),
      ...(p.sellerTaxOffice ? [[L("sellerTaxOffice"), p.sellerTaxOffice] as [string,string]] : []),
      ...(p.sellerTaxNumber ? [[L("sellerTaxNumber"), p.sellerTaxNumber] as [string,string]] : []),
      ...(p.sellerPhone ? [[L("sellerPhone"), p.sellerPhone] as [string,string]] : []),
      ...(p.sellerEmail ? [[L("sellerEmail"), p.sellerEmail] as [string,string]] : []),
      [L("agency"), p.agencyName],
      [L("bookingNo"), p.bookingNo],
      [L("status"), statusLabel],
      [L("hotel"), `${p.hotelName}, ${p.hotelLocation}`],
      [L("stay"), `${trDate(p.checkIn)} – ${trDate(p.checkOut)} (${p.nights} ${L("nights")})`],
      [L("room"), `${p.roomName} × ${p.rooms} · ${p.board}`],
      [L("cancellation"), ratePlanTermsText(p.cancellationPolicy, p.paymentTerms)],
      [L("perRoom"), p.roomOccupancies?.map((r, i) => {
        const roomLabel = L("roomNo", { n: String(i + 1) });
        return `${roomLabel}: ${r.adults} ${L("adult")}, ${r.children} ${L("child")}${r.children ? ` (${r.childAges.join(", ")})` : ""}`;
      }).join("\n") || "Legacy booking"],
      [L("guests"), p.guests.map(g => `${g.name} (${g.type === "child" ? `${L("child")} ${g.age}` : L("adult")}, ${g.nationality})`).join("\n")],
      [L("contractAmount"), `${p.contractAmount} ${p.contractCurrency}`],
      [L("paymentAmount"), `${p.paymentAmount} ${p.paymentCurrency}`]
    ];
    if (p.fx) rows.push([L("exchangeRate"),
      [p.contractCurrency !== "EUR" ? `1 ${p.contractCurrency} = ${p.fx.contractEurPerUnit} EUR` : null,
       p.paymentCurrency !== "EUR" ? `1 ${p.paymentCurrency} = ${p.fx.paymentEurPerUnit} EUR` : null].filter(Boolean).join("; ") +
      `${p.fx.source ? ` · ${p.fx.source}` : ""}${p.fx.validAt ? ` · ${trDate(p.fx.validAt)}` : ""} · ${L("rounding")}`]);
    for (const [label, value] of rows) {
      const y = doc.y;
      doc.font("bold").fontSize(10).text(label, 50, y, { width: 190 });
      const labelBottom = doc.y;
      doc.font("regular").fontSize(10).text(value, 250, y, { width: 295 });
      doc.y = Math.max(labelBottom, doc.y) + 6;
    }

    // S1-354: event supplement lines shown by name
    if (p.eventSupplements && p.eventSupplements.length > 0) {
      doc.moveDown(1);
      doc.font("bold").fontSize(10).text(L("eventSupplements"), 50);
      doc.moveDown(0.5);
      for (const s of p.eventSupplements) {
        doc.font("regular").fontSize(10).text(`${s.name} — ${formatMinor(s.amount, p.minorUnits)}`, 50);
        doc.moveDown(0.4);
      }
      if (p.eventSupplementTotalMinor != null) {
        doc.font("bold").fontSize(10).text(L("eventSupplementTotal"), 50);
        doc.font("regular").fontSize(10).text(formatMinor(p.eventSupplementTotalMinor, p.minorUnits), 250);
        doc.moveDown(0.5);
      }
    }

    doc.moveDown(2);
    doc.font("regular").fontSize(8)
      .text(L("proformaInfo"), 50)
      .text("BED4BOOK · www.bed4book.com · founder@bed4book.com");
    doc.end();
  });
}
