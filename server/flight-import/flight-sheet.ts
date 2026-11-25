// FL1c (S1-151): the standard flight Excel template -> flight contract plans. Pure: no database.
// Template = the F1 field list of § S1.17: one header row, one flight per row, rows of the same
// contract_code form one contract. Invalid rows are collected with their 1-based sheet row and never
// reach the plan; valid rows are grouped under their contract.
import { zipMember } from "../contract-import/excel-reader";

export const MAX_ROWS_PER_IMPORT = 20_000;
export const CANCELLATION_TYPES = ["no_show", "cancellable", "partially_cancellable"];
export const FLIGHT_KINDS = ["charter", "scheduled"];

/** Headers a sheet must carry; any other set is not the standard template. */
const REQUIRED_HEADERS = [
  "contract_code", "contract_name", "currency", "cancellation_type",
  "flight_no", "origin", "destination", "kind", "cabin_class", "net_fare"
];

export interface SheetError { row: number; field: string; message: string }
export interface FarePlan {
  row: number; flightNo: string; airlineName: string; origin: string; destination: string; kind: string;
  aircraftType: string | null; capacity: number | null; allotment: number | null; baggageKg: number | null;
  cabinClass: string; netFareMinor: number; releaseDays: number | null;
}
export interface ContractPlan {
  code: string; name: string; currency: string; cancellationType: string;
  validFrom: string | null; validTo: string | null; fares: FarePlan[];
}
export interface FlightSheet { contracts: ContractPlan[]; errors: SheetError[]; rowCount: number }

const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|apos);/g, m =>
  ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" }[m] ?? m));
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => decode(m[1] ?? ""));

interface RawRow { row: number; cells: Record<string, string> }

function rowsOf(file: Buffer): RawRow[] {
  const sheet = zipMember(file, "xl/worksheets/sheet1.xml");
  if (!sheet) throw Error("UNSUPPORTED_FLIGHT_SHEET");
  const shared = zipMember(file, "xl/sharedStrings.xml");
  const strings = shared
    ? [...shared.toString().matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m => texts(m[1] ?? "").join(""))
    : [];
  return [...sheet.toString().matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)].map((m, i) => {
    const cells: Record<string, string> = {};
    for (const c of (m[2] ?? "").matchAll(/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[1] ?? "")?.[1];
      if (!ref) continue;
      const raw = /<v>([\s\S]*?)<\/v>/.exec(c[2] || "")?.[1];
      cells[ref] = /\bt="s"/.test(c[1] ?? "") ? strings[Number(raw)] || ""
        : /\bt="inlineStr"/.test(c[1] ?? "") ? texts(c[2] || "").join("") : raw || "";
    }
    return { row: Number(/\br="(\d+)"/.exec(m[1] ?? "")?.[1] || i + 1), cells };
  });
}

const isInt = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
const intText = (s: string) => (/^\d+$/.test(s) ? Number(s) : NaN);
const calendar = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + "T00:00:00Z");
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};

/** Reads the standard template. Throws UNSUPPORTED_FLIGHT_SHEET when the header row is not it. */
export function readFlightSheet(file: Buffer): FlightSheet {
  const rows = rowsOf(file);
  const header = rows[0];
  if (!header) throw Error("UNSUPPORTED_FLIGHT_SHEET");
  const columns: Record<string, string> = {};
  for (const [at, label] of Object.entries(header.cells)) columns[label.trim().toLowerCase()] = at;
  if (REQUIRED_HEADERS.some(name => !columns[name])) throw Error("UNSUPPORTED_FLIGHT_SHEET");

  const errors: SheetError[] = [];
  const byCode = new Map<string, ContractPlan>();
  let rowCount = 0;
  for (const raw of rows.slice(1)) {
    const val = (name: string) => (columns[name] ? String(raw.cells[columns[name]] ?? "").trim() : "");
    if (!Object.values(raw.cells).some(v => v.trim())) continue;
    rowCount++;
    const fail = (field: string, message: string) => { errors.push({ row: raw.row, field, message }); };

    const code = val("contract_code"), name = val("contract_name"), currency = val("currency").toUpperCase();
    const cancellation = val("cancellation_type"), from = val("valid_from"), to = val("valid_to");
    if (!/^[A-Z0-9_-]{1,40}$/.test(code)) { fail("contract_code", "INVALID"); continue; }
    if (!name || name.length > 200) { fail("contract_name", "REQUIRED"); continue; }
    if (!/^[A-Z]{3}$/.test(currency)) { fail("currency", "INVALID"); continue; }
    if (!CANCELLATION_TYPES.includes(cancellation)) { fail("cancellation_type", "INVALID"); continue; }
    if ((from && !calendar(from)) || (to && !calendar(to)) || (from && to && to < from)) { fail("valid_to", "INVALID"); continue; }

    const flightNo = val("flight_no"), origin = val("origin").toUpperCase(), destination = val("destination").toUpperCase();
    const kind = val("kind").toLowerCase(), cabin = val("cabin_class");
    if (!flightNo || flightNo.length > 20) { fail("flight_no", "REQUIRED"); continue; }
    if (!/^[A-Z]{3}$/.test(origin)) { fail("origin", "INVALID"); continue; }
    if (!/^[A-Z]{3}$/.test(destination) || destination === origin) { fail("destination", "INVALID"); continue; }
    if (!FLIGHT_KINDS.includes(kind)) { fail("kind", "INVALID"); continue; }
    if (!cabin || cabin.length > 60) { fail("cabin_class", "REQUIRED"); continue; }

    const fareText = val("net_fare");
    if (!/^\d+(?:\.\d{1,2})?$/.test(fareText)) { fail("net_fare", "REQUIRED"); continue; }
    const netFareMinor = Math.round(Number(fareText) * 100);

    const capacityText = val("capacity"), baggageText = val("baggage_kg"), releaseText = val("release_days");
    const capacity = capacityText ? intText(capacityText) : null;
    if (capacity !== null && !isInt(capacity, 1, 900)) { fail("capacity", "INVALID"); continue; }
    const baggageKg = baggageText ? intText(baggageText) : null;
    if (baggageKg !== null && !isInt(baggageKg, 0, 100)) { fail("baggage_kg", "INVALID"); continue; }
    const releaseDays = releaseText ? intText(releaseText) : null;
    if (releaseDays !== null && !isInt(releaseDays, 0, 365)) { fail("release_days", "INVALID"); continue; }

    // S1-152: a charter block is mandatory, a scheduled row must not carry one.
    const allotmentText = val("allotment");
    const allotment = allotmentText ? intText(allotmentText) : null;
    if (kind === "charter" && (allotment === null || !isInt(allotment, 1, 900))) { fail("allotment", "REQUIRED"); continue; }
    if (kind === "scheduled" && allotment !== null) { fail("allotment", "SCHEDULED_HAS_BLOCK"); continue; }
    if (allotment !== null && capacity !== null && allotment > capacity) { fail("allotment", "EXCEEDS_CAPACITY"); continue; }

    const aircraft = val("aircraft_type");
    if (aircraft.length > 60) { fail("aircraft_type", "INVALID"); continue; }

    let contract = byCode.get(code);
    if (!contract) {
      contract = { code, name, currency, cancellationType: cancellation, validFrom: from || null, validTo: to || null, fares: [] };
      byCode.set(code, contract);
    }
    contract.fares.push({ row: raw.row, flightNo, airlineName: val("airline"), origin, destination, kind,
      aircraftType: aircraft || null, capacity, allotment, baggageKg, cabinClass: cabin, netFareMinor, releaseDays });
  }
  if (rowCount > MAX_ROWS_PER_IMPORT) throw Error("FILE_TOO_LARGE");
  return { contracts: [...byCode.values()], errors, rowCount };
}
