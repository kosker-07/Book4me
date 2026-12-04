import { inflateRawSync } from "node:zlib";
import { contractOccupancyKey, parseOccupancyKey } from "../occupancy-pricing";

// Decompression caps: a small workbook must not expand into gigabytes (zip bomb).
const MAX_ENTRY_BYTES=50*1024*1024, MAX_TOTAL_BYTES=120*1024*1024;

export type GridWarning = { sheet: string; row: number; code: string; message: string };
type GridDateRange = { from: string; to: string };
export type GridPeriod = GridDateRange & {
  extra_ranges: GridDateRange[];
  min_stay: number | null;
  release_days: number | null;
  allotment: number;
  prices: Record<string, number>;
  exactOccupancyOnly?: boolean;
  acceptsDatedAllotment?: boolean;
};
export type RoomCapacity = { adults: number; children: number; infants: number };
export type ContractPriceCell = GridDateRange & { combination: { label: string }; amount: string; currency: string; source: GridSource; reviewAnswerId?: string };
export type CapacityEvidence = { rule: GridSource; priceCells: GridSource[] };
export type ContractRoomHeader = { roomCount: number | null; size: number | null; source: GridSource; capacityEvidence?: CapacityEvidence };
export type GridRoom = { name: string; description: string; periods: GridPeriod[]; max_text: string | null; capacity: RoomCapacity | null;
  pendingDoublePrices?: { questionId: string; period: GridPeriod }[];
  priceCells?: ContractPriceCell[]; header?: ContractRoomHeader };
export type GridQuestion = GridSource & { id: string; code: string; message: string; answerType: QuestionAnswerType; hotel: string; room: string | null; from?: string; to?: string; allotment?: number; roomSource?: GridSource };
export type GridHotel = { name: string; region: string; concept: string; currency: string; market: string; sheet: string; notes: string[]; rooms: GridRoom[]; questions?: GridQuestion[] };
export type GridPreview = { hotels: GridHotel[]; skipped: {sheet:string;reason:string}[]; warnings: GridWarning[] };
type Sheet = { name:string; rows:Map<number,Map<number,string>> };
type SheetPeriod = Omit<GridPeriod, "allotment" | "prices"> & { col: number };
const decode=(s:string)=>s.replace(/&(?:amp|lt|gt|quot|apos);/g,m=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'"}[m]??m));
const texts=(s:string)=>[...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>decode(m[1]??"")).join("");
const attr=(s:string,k:string)=>new RegExp("\\b"+k+"=\"([^\"]*)\"").exec(s)?.[1]??"";
export function entries(file:Buffer):Map<string,Buffer>{
 if(file.length>10485760)throw Error("FILE_TOO_LARGE");
 if(file.subarray(0,2).toString()!=="PK")throw Error("INVALID_XLSX");
 const out=new Map<string,Buffer>();let p=0,total=0;
 while(p+30<=file.length&&file.readUInt32LE(p)===0x04034b50){
  const flags=file.readUInt16LE(p+6),method=file.readUInt16LE(p+8),size=file.readUInt32LE(p+18),nl=file.readUInt16LE(p+26),el=file.readUInt16LE(p+28);
  const start=p+30+nl+el;if(flags&8||start+size>file.length)throw Error("INVALID_XLSX");
  const name=file.subarray(p+30,p+30+nl).toString();
  if(name.startsWith("xl/")&&(name.endsWith(".xml")||name.endsWith(".rels"))){
   if(method!==0&&method!==8)throw Error("INVALID_XLSX");
   const part=method===0?file.subarray(start,start+size):inflateRawSync(file.subarray(start,start+size),{maxOutputLength:MAX_ENTRY_BYTES});
   total+=part.length;if(total>MAX_TOTAL_BYTES)throw Error("FILE_TOO_LARGE");out.set(name,part);
  }p=start+size;
 }
 if(!out.has("xl/workbook.xml"))throw Error("INVALID_XLSX");return out;
}
// XLSX stores only the top-left anchor as the visible value of a merged range. Some
// workbooks retain old formulas in covered cells; those bytes are archived, not prices.
function clearCoveredMergeCells(rows: Map<number,Map<number,string>>,xml:string) {
 const ranges:{top:number;bottom:number;left:number;right:number}[]=[];
 const column=(name:string)=>{let n=0;for(const c of name)n=n*26+c.charCodeAt(0)-64;return n;};
 for(const found of xml.matchAll(/<mergeCell\b[^>]*\bref="\$?([A-Z]{1,3})\$?([1-9]\d{0,6}):\$?([A-Z]{1,3})\$?([1-9]\d{0,6})"[^>]*\/?>/g)){
  const top=Number(found[2]),bottom=Number(found[4]),left=column(found[1]!),right=column(found[3]!);
  if(top>bottom||bottom>1048576||left>right||right>16384)continue;
  if(left!==right||top!==bottom)ranges.push({top,bottom,left,right});
 }
 if(!ranges.length)return;
 ranges.sort((a,b)=>a.top-b.top);
 let cursor=0, active:typeof ranges=[];
 for(const yn of [...rows.keys()].sort((a,b)=>a-b)){
  active=active.filter(r=>r.bottom>=yn);
  while(cursor<ranges.length && ranges[cursor]!.top<=yn){
   const r=ranges[cursor++]!;
   if(r.bottom>=yn)active.push(r);
  }
  if(!active.length)continue;
  const intervals=active.map(r=>[r.left+(yn===r.top?1:0),r.right] as const).filter(([a,b])=>a<=b).sort(([a],[b])=>a-b);
  const cells=rows.get(yn)!, cols=[...cells.keys()].sort((a,b)=>a-b);
  let i=0;
  for(const col of cols){
   while(i<intervals.length&&intervals[i]![1]<col)i++;
   if(i<intervals.length&&intervals[i]![0]<=col)cells.delete(col);
  }
 }
}
export function parseSheets(file:Buffer):Sheet[]{
 const zip=entries(file),wb=zip.get("xl/workbook.xml")?.toString()??"",rels=zip.get("xl/_rels/workbook.xml.rels")?.toString()??"";
 const shared=[...(zip.get("xl/sharedStrings.xml")?.toString()??"").matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>texts(m[1]??""));
 const paths=new Map<string,string>();
 for(const m of rels.matchAll(/<Relationship\b([^>]*?)\/?\s*>/g)){
  const a=m[1]??"",target=attr(a,"Target");
  paths.set(attr(a,"Id"),target.startsWith("/")?target.slice(1):"xl/"+target.replace(/^\.\.\//,""));
 }
 const result:Sheet[]=[];let index=0;
 for(const m of wb.matchAll(/<sheet\b([^>]*?)\/?\s*>/g)){
  index++;const a=m[1]??"",name=decode(attr(a,"name")),path=paths.get(attr(a,"r:id"))??"xl/worksheets/sheet"+index+".xml";
  const xml=zip.get(path)?.toString()??"",rows=new Map<number,Map<number,string>>();
  for(const r of xml.matchAll(/<row\b([^>]*?)>([\s\S]*?)<\/row>/g)){
   const rn=Number(attr(r[1]??"","r"));if(!rn)continue;const cells=new Map<number,string>();
   for(const c of (r[2]??"").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
    const a=c[1]??"",ref=attr(a,"r"),letters=/^[A-Z]+/.exec(ref)?.[0]??"";
    let col=0;for(const ch of letters)col=col*26+ch.charCodeAt(0)-64;
    if(!col)continue;const body=c[2]??"",raw=/<v>([\s\S]*?)<\/v>/.exec(body)?.[1]??"";
    const v=attr(a,"t")==="s"?shared[Number(raw)]??"":attr(a,"t")==="inlineStr"?texts(body):raw;
    if(v.trim())cells.set(col,decode(v).trim());
   }rows.set(rn,cells);
  }
  clearCoveredMergeCells(rows,xml);
  result.push({name,rows});
 }return result;
}
const cell=(s:Sheet,r:number,c:number)=>s.rows.get(r)?.get(c)??"";
/** Currency cell -> ISO code. Unknown text gives "???" so the import shows INVALID_CURRENCY instead of guessing EUR. */
export function currencyOf(v:string):string{
 const u=v.toUpperCase().trim();if(!u)return "EUR";
 if(/(^|[^A-Z])(TRY|TL)([^A-Z]|$)|₺/.test(u))return "TRY";
 if(/(^|[^A-Z])EUR(O)?([^A-Z]|$)|€/.test(u))return "EUR";
 if(/(^|[^A-Z])USD([^A-Z]|$)|\$/.test(u))return "USD";
 if(/(^|[^A-Z])GBP([^A-Z]|$)|£/.test(u))return "GBP";
 return /^[A-Z]{3}$/.test(u)?u:"???";
}
function asDate(v:string):string|null{
 if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
  const day = new Date(v + "T00:00:00Z");
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === v ? v : null;
 }
 if(/^\d{5}(?:\.0+)?$/.test(v)){const d=new Date(Date.UTC(1899,11,30)+Number(v)*86400000);return d.toISOString().slice(0,10);}
 const m=/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(v);
 if(!m)return null;const d=Number(m[1]??0),mo=Number(m[2]??0),y=Number(m[3]??0),x=new Date(Date.UTC(y,mo-1,d));
 return x.getUTCDate()===d&&x.getUTCMonth()===mo-1?x.toISOString().slice(0,10):null;
}
function key(label:string):string|null{
 const v=label.toUpperCase().replace(/\s+/g," ").trim();
 if(/^(IN DBL PP|PER PERSON IN DBL)$/.test(v))return "pp_dbl";
 if(/^(DOUBLE|DBL)$/.test(v))return "dbl";
 if(/^(SINGLE|SNG)$/.test(v))return "sgl";
 if(/^(DOUBLE\s*\+\s*EXTRA BED|DBL\s*\+\s*EXB)$/.test(v))return "dbl_exb";
 if(v==="ROOM")return "room";
 const pax=/^([234])\s*(?:PAX|AD|ADL)$/.exec(v);if(pax)return "pax"+pax[1];
 const single=/^(?:SINGLE|SNG)\s*\+\s*(\d+)\s*(?:CHD|CHILD)$/.exec(v);
 if(single)return "sgl_chd_"+single[1];
 const family=/^(\d+)\s*(?:AD|ADL|ADULT)\s*\+\s*(\d+)\s*(?:CHD|CHILD)$/.exec(v);
 if(family)return "adl"+family[1]+"_chd_"+family[2];
 if(/CHD|CHILD/.test(v)&&/ADL|AD|ADULT|DBL|SNG/.test(v))return "child_"+v.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");
 return null;
}
function excelColumn(col: number): string {
 let out = "";
 for (let c = col; c > 0; c = Math.floor((c - 1) / 26)) out = String.fromCharCode(65 + ((c - 1) % 26)) + out;
 return out;
}
function parse(s:Sheet,warnings:GridWarning[]):GridHotel|null{
 const ids=[...s.rows.keys()].sort((a,b)=>a-b);
 const blocks=ids.filter(r=>cell(s,r,1)!==""&&/ALLOTMENT/i.test(cell(s,r+1,1)));if(!blocks.length)return null;
 const first=blocks[0]??Infinity;let name="",region="",concept="",currency="EUR",market="";
 for(const r of ids.filter(r=>r<first)){
  const a=cell(s,r,1),b=cell(s,r,2);
  if(/^hotel\s*name/i.test(a))name=b;
  if(/^region/i.test(a))region=b;
  if(/^concept/i.test(a))concept=b;
  if(/^currency/i.test(a))currency=currencyOf(b);
  if(/^market\b/i.test(a)&&b.trim()!=="")market=b;
 }
 if(!name)name=ids.filter(r=>r<first).map(r=>cell(s,r,1)).find(v=>/CRYSTAL/i.test(v))??s.name;
 const lines=name.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(lines.length>1){name=lines[0]??name;const last=lines[lines.length-1]??"";if(/^(KEMER|BELEK|SIDE|ALANYA|ANTALYA|LARA|BODRUM|KUNDU)$/i.test(last))region=last;}
 name=name.trim();region=region.trim();
 const periods: SheetPeriod[] = [];
 for (const r of ids.filter(row => row < first)) {
  const dates = [...(s.rows.get(r)?.entries() ?? [])].flatMap(([col, raw]) => {
   const day = col > 1 ? asDate(raw) : null;
   return day ? [{ col, day }] : [];
  });
  if (dates.length < 2) continue;

  // In Sejour the period letter sits above the start column of each pair.
  const pairedHeadings = dates.length % 2 === 0 && dates.every(({ col }, index) => {
   const heading = cell(s, r - 1, col);
   return index % 2 === 0 ? /^[A-Z]+$/i.test(heading) : heading === "";
  });
  const vertical = !pairedHeadings
   && dates.filter(({ col }) => asDate(cell(s, r + 1, col))).length >= Math.max(2, dates.length - 1);
  if (vertical) {
   for (const { col, day: from } of dates) {
    const to = asDate(cell(s, r + 1, col));
    if (to) periods.push({ col, from, to, extra_ranges: [], min_stay: null, release_days: null });
   }
  } else {
   for (let j = 0; j + 1 < dates.length; j += 2) {
    const start = dates[j];
    const end = dates[j + 1];
    if (!start || !end) continue;
    const rawFrom = cell(s, r + 1, start.col);
    const rawTo = cell(s, r + 1, end.col);
    const extra_ranges: GridDateRange[] = [];
    if (rawFrom || rawTo) {
     const from = asDate(rawFrom);
     const to = asDate(rawTo);
     if (from && to && from <= to) {
      extra_ranges.push({ from, to });
     } else {
      warnings.push({
       sheet: s.name,
       row: r + 1,
       code: "INVALID_EXTRA_PERIOD",
       message: `Ek tarih aralığı okunamadı: ${rawFrom} / ${rawTo}`,
      });
     }
    }
    periods.push({
     col: start.col,
     from: start.day,
     to: end.day,
     extra_ranges,
     min_stay: null,
     release_days: null,
    });
   }
  }
  if (periods.length) break;
 }
 if (!periods.length) return null;

 const notes: string[] = [];
 const conditionRows = new Set<number>();
 for (const r of ids) {
  const label = cell(s, r, 1);
  if (/^other\s+conditions\s*:?$/i.test(label)) {
   conditionRows.add(r);
   const note = cell(s, r, 2) || cell(s, r, periods[0]?.col ?? 2);
   if (note) notes.push(note);
   continue;
  }
  const field = /^release\s+days?\s*:?$/i.test(label) ? "release_days"
   : /^min(?:imum)?\.?\s+stay\s*:?$/i.test(label) ? "min_stay" : null;
  if (!field) continue;
  conditionRows.add(r);
  for (const period of periods) {
   const raw = cell(s, r, period.col);
   const days = Number(raw);
   if (raw && Number.isSafeInteger(days) && days >= 0) period[field] = days;
  }
 }

 const rooms:GridRoom[]=[];
 for(let i=0;i<blocks.length;i++){
  const start=blocks[i]??0,end=blocks[i+1]??(Math.max(...ids)+1);
  const rawName = cell(s, start, 1);
  const extraText = [...(s.rows.get(start)?.entries() ?? [])].filter(([c]) => c > 2).map(([, v]) => v)
    .filter(v => /maximum|max\s+\d|can take|infant|adult|chd|pax/i.test(v)).join(" ");
  const maxText = [rawName, extraText].filter(Boolean).join(" ").trim() || null;
  const room: GridRoom = {
   name: cleanRoomName(rawName),
   description: maxText ?? rawName,
   max_text: maxText,
   capacity: parseCapacity(maxText),
   periods: periods.map(({ col: _col, extra_ranges, ...period }) => ({
    ...period,
    extra_ranges: extra_ranges.map(range => ({ ...range })),
    allotment: 0,
    prices: {},
   })),
  };
  for(let j=0;j<periods.length;j++){
   const p=periods[j],target=room.periods[j];if(!p||!target)continue;
   const raw=cell(s,start+1,p.col);
   if(/ON\s*REQUEST/i.test(raw)){warnings.push({sheet:s.name,row:start+1,code:"ON_REQUEST",message:"ON_REQUEST (satışa açılmaz)"});continue;}
   target.allotment=[...raw.matchAll(/\d+/g)].reduce((sum,m)=>sum+Number(m[0]??0),0);
  }
  const cellsByOccupancy = new Map<string, ContractPriceCell[]>();
  for(let r=start+2;r<end;r++){
   if (conditionRows.has(r)) continue;
   const label=cell(s,r,1);if(!label)continue;
   const values=periods.map(p=>cell(s,r,p.col));if(!values.some(Boolean))continue;
   const occupancy=key(label);if(!occupancy){warnings.push({sheet:s.name,row:r,code:"UNKNOWN_OCCUPANCY",message:label});continue;}
   const nums=values.map(v=>v?Number(v.replace(",",".")):NaN);
   const valid=nums.filter(n=>Number.isFinite(n)&&n>=0).sort((a,b)=>a-b);
   const median=valid.length?(valid.length%2?valid[Math.floor(valid.length/2)]??0:((valid[valid.length/2-1]??0)+(valid[valid.length/2]??0))/2):0;
   for(let j=0;j<periods.length;j++){
    const n=nums[j],target=room.periods[j];if(!target)continue;
    if(n===undefined||!Number.isFinite(n)||n<0){warnings.push({sheet:s.name,row:r,code:"EMPTY_PRICE",message:label});continue;}
    target.prices[occupancy]=n;
    const source = { sheet: s.name, cell: excelColumn(periods[j]!.col) + r };
    cellsByOccupancy.set(JSON.stringify([j, occupancy]), [target, ...target.extra_ranges].map(({from, to}) => ({
     from, to, combination: { label }, amount: n.toFixed(2), currency, source,
    })));
    if(median>0&&(n>3*median||n*3<median))warnings.push({sheet:s.name,row:r,code:"PRICE_OUTLIER",message:label+": "+n});
   }
  }for(const p of room.periods){
   if(p.prices.dbl===undefined&&p.prices.pax2===undefined&&p.prices.room===undefined)
    warnings.push({sheet:s.name,row:start,code:"NO_BASE_PRICE",message:room.name+": dbl/pax2/room fiyatı bulunamadı"});
  }room.priceCells = [...cellsByOccupancy.values()].flat(); rooms.push(room);
 }return {name,region,concept,currency,market:market.trim(),sheet:s.name,notes,rooms};
}
export function readGridPreview(file:Buffer):GridPreview{
 const warnings:GridWarning[]=[],hotels:GridHotel[]=[],skipped:GridPreview["skipped"]=[];
 for(const s of parseSheets(file)){const hotel=parse(s,warnings);if(hotel)hotels.push(hotel);else skipped.push({sheet:s.name,reason:"Oda bloğu veya dönem bulunamadı"});}
 return {hotels,skipped,warnings};
}

// --- S1.36 layout-free contract read ---------------------------------------------------------
/** The S1.36 SEJOUR family states every room's capacity in words on the header row. S1.36 has no
 *  exception by file age, so those workbooks go through readContract too: their placeholder cells
 *  become questions and are answered, never loaded as a price. */
export function isSejourLayout(file: Buffer): boolean {
  for (const s of parseSheets(file))
    for (const row of s.rows.values())
      for (const v of row.values())
        if (/maximum\s+accom+odation\s+in\s+room/i.test(v)) return true;
  return false;
}
// Every value keeps the sheet and cell it came from. A field the contract does not have is listed
// in not_in_contract instead of taking a default; anything ambiguous becomes a question.
export type GridSource = { sheet: string; cell: string };
export type GridPrice = GridSource & { amount: number; label?: string };
export type ContractPeriod = {
  from: string; to: string;
  header_cells: string[];
  extra_ranges: { from: string; to: string; header_cells: string[] }[];
  release_days: number | null; min_stay: number | null;
  allotment: GridPrice | null;
  status: "open" | "closed" | "close_out" | "on_request" | "ask_and_sale";
};
export type ContractRoom = {
  name: string; raw_name: string; source: GridSource;
  count: number | null; area_m2: number | null; max_text: string | null;
  capacity: { adults: number; children: number; infants: number } | null;
  sales_status: "open" | "ask_and_sale";
  periods: (ContractPeriod & { prices: Record<string, GridPrice> })[];
};
export type ContractHotel = {
  name: string; region: string; concept: string; currency: string; market: string; sheet: string;
  periods: { from: string; to: string; header_cells: string[]; extra_ranges: { from: string; to: string; header_cells: string[] }[] }[];
  rooms: ContractRoom[];
  promotions: { text: string; source: GridSource }[];
  markets: { included: string[]; excluded: string[] };
  payment_terms: string[]; cancellation_terms: string[]; no_show: string[];
  not_in_contract: string[];
  listedCombinationsSetCapacity?: GridSource;
  unread: (GridSource & { id: string; value: string; text: string; resolution: null })[];
  questions: GridQuestion[];
};
export type QuestionAnswerType = "date_range" | "number" | "currency" | "choice";
/** The confirm can only take an answer in the shape the question asks for. One shared list: the
 *  reader's codes and the answer types the resolve route validates against. */
export const questionAnswerType = (code: string): QuestionAnswerType => {
  switch (code) {
    case "MISSING_CURRENCY": return "currency";
    case "BROKEN_DATE": case "MISSING_EB": case "EARLY_BOOKING_MISSING": case "CLOSED_DAYS": return "date_range";
    case "PERIODLESS_ALLOTMENT": case "ALLOTMENT_WITHOUT_PERIOD": return "date_range";
    case "MISSING_MIN_STAY": case "PLACEHOLDER_PRICE":
    case "CAPACITY_UNREADABLE": case "MISSING_DOUBLE_PRICE": case "NO_ALLOTMENT": return "number";
    default: return "choice";
  }
};
export type ContractFile = { hotels: ContractHotel[]; skipped: { sheet: string; reason: string }[]; warnings: GridWarning[] };
const colName = (c: number): string => { let s = ""; for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const a1 = (col: number, row: number): string => colName(col) + row;
const round2 = (raw: string): number => Math.round(Number(raw.replace(",", ".")) * 100) / 100;
const numberAt = (s: Sheet, r: number, c: number): number | null => {
  const raw = cell(s, r, c);
  if (!raw) return null;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) && raw.replace(".", "").replace(",", "").replace(/-/g, "").trim() !== "" && /^-?[\d.,]+$/.test(raw) ? n : null;
};
const labelAt = (s: Sheet, r: number): string => cell(s, r, 1) || cell(s, r, 2);
const isCloseOut = (v: string): boolean => /CLOSE[\s-]*OUT/i.test(v);
const isOnRequest = (v: string): boolean => /ON\s*REQUEST|SOR[\s-]*SAT/i.test(v);

function isStructural(raw: string): boolean {
  const u = raw.toUpperCase().replace(/\s+/g, " ").trim();
  if (!u) return true;
  if (/^CHILD REDUCTIONS|ACCOMMODATION CALCULATION|^CHILDREN ACCOMMODATION/.test(u)) return true;
  if (/^ALLOTMENT\b|^KONTENJAN\b/.test(u)) return true;
  if (/RELEASE|OPSİYON|OPSIYON|MINIMUM?\s*(STAY|KONAKLAMA)|^MIN STAY\b/.test(u)) return true;
  if (/^CONDITIONS?\b|^KOŞULLAR|^SARTLAR|^UYGULAMA|^OTHER CONDITIONS/.test(u)) return true;
  if (/PROMOTION|İNDİRİM|INDIRIM|ERKEN REZERVASYON|EARLY BOOKING|^EB\d|DISCOUNT|KICKBACK|TURBO BONUS|HOTEL EXTRA|FREE OF CHARGE|28\.02/.test(u)) return true;
  if (/^PRICES?\b|^CONCEPT\b|^CURRENCY\b|^HOTEL NAME\b|^REGION\b|^MARKET\b|^PAYMENT\b|^NOTE\b|^WEB SITE\b|^AİRCONDİTİON|^AIRCONDITION/.test(u)) return true;
  return false;
}

function isOccupancy(raw: string): boolean {
  const u = raw.toUpperCase().replace(/\s+/g, " ").trim();
  if (!u || u.length > 70) return false;
  // A room name carries its stock/size and max-pax sentence; it is never an occupancy line.
  if (/NR\.?\s*OF|M²/i.test(u)) return false;
  if (/^CHILD REDUCTIONS|ACCOMMODATION CALCULATION/.test(u)) return false;
  if (/PER\s*PERSON|PER\s*PAX|IN\s*DBL\s*PP|^P\.?P\.?$|^\(P\.?P\.?\)$/.test(u)) return true;
  if (/^DBL\b|^DOUBLE|^SINGLE|^SNG\b|^TRIPLE|^ROOM$/.test(u)) return true;
  if (/^UNIT\b/.test(u)) return true;
  if (/^\d+\s*\+\s*\d+/.test(u)) return true;
  if (/^\d+\s*(?:[-–]\s*\d+\s*)?PAX\b/.test(u)) return true;
  if (/^\d+\s*(?:ADL|AD|ADULTS?)\b/.test(u)) return true;
  if (/\bADL\b|\bADULTS?\b|\bCHD\b|\bCHILD(REN)?\b|\bINF(ANT)?\b|\bPAX\b/.test(u)) return true;
  return false;
}

// S1-381: a room name is the type only. Stock count, m² and capacity notes belong to the room
// details, so the name is cut at the first group that carries them.
const cleanRoomName = (raw: string): string => {
  let n = (raw.split(/\r?\n/)[0] ?? raw).trim();
  for (const g of n.matchAll(/\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) {
    const inner = g[1] ?? "";
    if (/m²|m2\b|\bROOMS?\b|can take|infant|adults?\b|\bCHD\b|\bPAX\b|max(?:imum)?\b/i.test(inner)) {
      n = n.slice(0, g.index).trim();
      break;
    }
  }
  return n.replace(/\s*\*+\s*$/, "").trim();
};

function parseCapacity(text: string | null): RoomCapacity | null {
  if (!text) return null;
  const u = text.toLowerCase().replace(/\s+/g, " ");
  let adults = 0, children = 0, infants = 0;
  // "2 Adult + 1 CHD", "3 Adult", "4 Adult or 3 Adult + 1 CHD"
  for (const m of u.matchAll(/(\d+)\s*(?:adults?|adl|ad)\b(?:\s*\+\s*(\d+)\s*(?:chd|child|children)\b)?/g)) {
    adults = Math.max(adults, Number(m[1]));
    if (m[2]) children = Math.max(children, Number(m[2]));
  }
  // "Max 2+2 or 3+1"
  for (const m of u.matchAll(/(\d+)\s*\+\s*(\d+)/g)) {
    adults = Math.max(adults, Number(m[1]));
    children = Math.max(children, Number(m[2]));
  }
  // "3 pax", "2 persons"
  for (const m of u.matchAll(/(\d+)\s*(?:pax|persons?)\b/g)) adults = Math.max(adults, Number(m[1]));
  // "Can take additionally 2 infants (0-1,99)"
  for (const m of u.matchAll(/(\d+)\s*infants?\b/g)) infants = Math.max(infants, Number(m[1]));
  if (!adults) return null;
  return { adults, children, infants };
}

type BasePeriod = { from: string; to: string; header_cells: string[]; extra_ranges: { from: string; to: string; header_cells: string[] }[]; release_days: number | null; min_stay: number | null; startCol: number; endCol: number };

function dateCells(s: Sheet, r: number): { col: number; day: string }[] {
  const row = s.rows.get(r);
  if (!row) return [];
  return [...row.entries()]
    .map(([col, raw]) => ({ col, day: col >= 2 ? asDate(raw) : null }))
    .filter((x): x is { col: number; day: string } => !!x.day)
    .sort((a, b) => a.col - b.col);
}

function findPeriods(s: Sheet, maxRow: number): { periods: BasePeriod[]; secondary: { col: number; day: string }[]; headerRow: number; lastHeaderRow: number } | null {
  const ids = [...s.rows.keys()].sort((a, b) => a - b).filter(r => r <= maxRow);
  let headerRow = 0, dates: { col: number; day: string }[] = [];
  for (const r of ids) {
    const d = dateCells(s, r);
    if (d.length >= 2) { headerRow = r; dates = d; break; }
  }
  if (!headerRow) return null;

  // A second date row just below is either the period END row (vertical layout) or
  // extra date ranges inside the period columns (horizontal layout).
  let secondary: { col: number; day: string }[] = [];
  let secondaryRow = 0, matches = 0;
  for (const r of [headerRow + 1, headerRow + 2, headerRow + 3]) {
    if (r > maxRow) break;
    const d = dateCells(s, r);
    if (!d.length) continue;
    const cols = new Set(d.map(x => x.col));
    const m = dates.filter(x => cols.has(x.col)).length;
    if (m > matches) { matches = m; secondary = d; secondaryRow = r; }
  }
  const vertical = !!secondaryRow && matches >= 2 && matches >= Math.ceil(dates.length * 0.6);
  const secondaryRowRef = secondaryRow;

  if (vertical) {
    const periods: BasePeriod[] = dates.map(x => {
      const end = secondary.find(y => y.col === x.col)?.day ?? x.day;
      return {
        from: x.day, to: end,
        header_cells: [a1(x.col, headerRow), a1(x.col, secondaryRowRef)],
        extra_ranges: [], release_days: null, min_stay: null,
        startCol: x.col, endCol: x.col,
      };
    });
    return { periods, secondary: [], headerRow, lastHeaderRow: secondaryRowRef };
  }

  const periods: BasePeriod[] = [];
  let i = 0;
  while (i < dates.length) {
    const start = dates[i]!;
    const next = dates[i + 1];
    if (!next) break;
    if (next.col === start.col + 1) {
      periods.push({
        from: start.day, to: next.day,
        header_cells: [a1(start.col, headerRow), a1(next.col, headerRow)],
        extra_ranges: [], release_days: null, min_stay: null,
        startCol: start.col, endCol: next.col,
      });
      i += 2;
      continue;
    }
    // A gap: a date in the row below ends this period (e.g. sungate D3 / D4:E4).
    const inside = secondary.filter(y => y.col >= start.col && y.col < next.col);
    if (inside.length) {
      const end = inside[inside.length - 1]!;
      periods.push({
        from: start.day, to: end.day,
        header_cells: [a1(start.col, headerRow), a1(end.col, secondaryRowRef)],
        extra_ranges: [], release_days: null, min_stay: null,
        startCol: start.col, endCol: end.col,
      });
      i += 1;
    } else {
      periods.push({
        from: start.day, to: next.day,
        header_cells: [a1(start.col, headerRow), a1(next.col, headerRow)],
        extra_ranges: [], release_days: null, min_stay: null,
        startCol: start.col, endCol: next.col,
      });
      i += 2;
    }
  }

  // Extra ranges: a row below whose date pair starts on a period's start column.
  for (let k = 0; k + 1 < secondary.length; k += 2) {
    const from = secondary[k]!, to = secondary[k + 1]!;
    const target = periods.find(p => p.startCol === from.col);
    if (!target) continue;
    if (target.extra_ranges.some(x => x.from === from.day && x.to === to.day)) continue;
    target.extra_ranges.push({
      from: from.day, to: to.day,
      header_cells: [a1(from.col, secondaryRowRef), a1(to.col, secondaryRowRef)],
    });
  }
  return { periods, secondary, headerRow, lastHeaderRow: secondaryRowRef || headerRow };
}

function hotelIdentity(s: Sheet, periods: BasePeriod[], headerRow: number) {
  const ids = [...s.rows.keys()].sort((a, b) => a - b);
  let name = "", region = "", concept = "", currency = "", market = "";
  const label = (re: RegExp): string => {
    for (const r of ids) {
      if (r >= headerRow) continue;
      const a = cell(s, r, 1);
      if (re.test(a)) { const v = cell(s, r, 2) || cell(s, r, 3) || cell(s, r, 5); if (v) return v; }
    }
    return "";
  };
  name = label(/^hotel\s*name/i);
  region = label(/^region/i);
  const conceptLabel = label(/^concept|^konsept/i);
  const currencyLabel = label(/^currency|^para birimi|^döviz|^doviz/i);

  // Hotel name fallback: the longest text cell in the first three rows.
  if (!name) {
    let best = "";
    for (const r of ids.filter(r => r <= 3)) {
      for (const [, v] of s.rows.get(r) ?? []) {
        if (/[A-Za-zÇĞİÖŞÜçğıöşü]{3,}/.test(v) && v.length > best.length) best = v;
      }
    }
    name = best;
  }
  // Concept fallback: the most descriptive cell naming the board concept.
  if (!conceptLabel) {
    for (const r of ids) {
      for (const [, v] of s.rows.get(r) ?? []) {
        const u = v.toUpperCase();
        if (/ALL\s*(EXCLUSIVE\s*)?ALL\s*INCLUSIVE|ULTRA\s*(ALL\s*INCLUSIVE|HERŞEY|HERSEY)|^UAI$/.test(u) && v.length <= 80 && v.length > concept.length) concept = v;
      }
    }
  } else concept = conceptLabel;

  // Currency: a label wins, else any Euro marker in the sheet (granada prices in EUR).
  if (currencyLabel) currency = currencyOf(currencyLabel);
  if (!currency) {
    for (const r of ids) {
      for (const [, v] of s.rows.get(r) ?? []) {
        if (/€|\bEUR\b|\bEURO\b/i.test(v)) { currency = "EUR"; break; }
      }
      if (currency) break;
    }
  }

  // Markets: the row(s) naming the market list.
  const included: string[] = [], excluded: string[] = [];
  for (const r of ids) {
    const row = s.rows.get(r);
    if (!row) continue;
    for (const [c, v] of row) {
      if (!/PAZAR|MARKET/i.test(v)) continue;
      if (!included.includes(v)) included.push(v);
      const nxt = row.get(c + 1);
      if (nxt && !included.includes(nxt)) included.push(nxt);
      if (/HARİÇ|HARIC|EXCLUDED?/i.test(v)) excluded.push(v);
    }
  }
  // A market is a short value, never a section label ("HARİÇ PAZARLAR:") or a heading sentence.
  const isMarketValue = (v: string) => {
    const t = v.trim();
    return t.length > 0 && t.length <= 60 && !/[:：]$/.test(t) && !/HARİÇ|HARIC|EXCLUDED?|EXCEPT/i.test(t)
      && !/^(tek\s+yetkili|yetkili|pazarlar?|markets?)\b/i.test(t);
  };
  if (!market) market = included.find(v => /PAZAR|MARKET/i.test(v) && isMarketValue(v)) ?? "";

  const promotions: { text: string; source: GridSource }[] = [];
  for (const r of ids) {
    for (const [c, v] of s.rows.get(r) ?? []) {
      if (c > 3 || v.length > 300) continue;
      if (/PROMOTION|DISCOUNT|İNDİRİM|INDIRIM|ERKEN REZERVASYON|EARLY BOOKING|^EB\d|KICKBACK|TURBO BONUS|28\.02/i.test(v)) {
        if (!promotions.some(p => p.text === v)) promotions.push({ text: v, source: { sheet: s.name, cell: a1(c, r) } });
      }
    }
  }

  return { name: (name.split(/\r?\n/)[0] ?? name).trim(), region: region.trim(), concept: concept.trim(), currency, market, promotions, markets: { included, excluded } };
}

function readSheet(s: Sheet): ContractHotel | null {
  const maxRow = Math.max(0, ...s.rows.keys());
  const found = findPeriods(s, maxRow);
  if (!found || !found.periods.length) return null;
  const ids = [...s.rows.keys()].sort((a, b) => a - b);
  const base = found.periods;

  // Release / minimum stay rows, keyed by each period's start column. Allotment is per room.
  for (const r of ids) {
    if (r <= found.lastHeaderRow) continue;
    const label = labelAt(s, r);
    if (!label) continue;
    const u = label.toUpperCase();
    if (/RELEASE|OPSİYON|OPSIYON/i.test(u)) {
      base.forEach(p => { const n = numberAt(s, r, p.startCol); if (n !== null) p.release_days = Math.trunc(n); });
    } else if (/MINIMUM?\s*(STAY|KONAKLAMA)|^MIN STAY\b/i.test(u)) {
      base.forEach(p => { const n = numberAt(s, r, p.startCol); if (n !== null) p.min_stay = Math.trunc(n); });
    }
  }

  // Room header rows: a name row whose next label row is an occupancy / allotment row.
  const headers: number[] = [];
  for (const r of ids) {
    if (r <= found.lastHeaderRow) continue;
    const label = labelAt(s, r);
    if (!label || isStructural(label) || isOccupancy(label)) continue;
    let next: string | null = null;
    for (const r2 of [r + 1, r + 2, r + 3]) {
      const l2 = labelAt(s, r2);
      if (l2) { next = l2; break; }
    }
    if (next && (isOccupancy(next) || /^ALLOTMENT\b/i.test(next))) headers.push(r);
  }
  if (!headers.length) return null;
  const lastRoomRow = headers[headers.length - 1]!;

  // Parse CLOSED_DAYS notes to extract date ranges before creating rooms
  const closedDateRanges: Array<{ from: string; to: string }> = [];
  const closedDaysCells = new Set<string>();
  for (const r of ids) {
    for (const [c, v] of s.rows.get(r) ?? []) {
      if (/HOTEL WILL BE CLOSED|KAPALI|CLOSED THESE DATES/i.test(v)) {
        // Parse date range from the message, e.g., "10.01.2022-10.02.2022"
        const dateMatch = /(\d{1,2}[./\-]\d{1,2}[./\-]\d{4})[\s-]+(\d{1,2}[./\-]\d{1,2}[./\-]\d{4})/.exec(v);
        if (dateMatch && dateMatch[1] && dateMatch[2]) {
          const from = asDate(dateMatch[1].replace(/\./g, "/")) ?? asDate(dateMatch[1].replace(/\-/g, "/"));
          const to = asDate(dateMatch[2].replace(/\./g, "/")) ?? asDate(dateMatch[2].replace(/\-/g, "/"));
          if (from && to) {
            closedDateRanges.push({ from, to });
            closedDaysCells.add(a1(c, r));
          }
        }
      }
    }
  }

  const rooms: ContractRoom[] = [];
  const unread: (GridSource & { value: string })[] = [];
  const questions: (GridSource & { code: string; message: string; room?: string; allotment?: number; roomSource?: GridSource })[] = [];
  const qSeen = new Set<string>();
  const addQuestion = (cellRef: string, code: string, message: string, room?: string, allotment?: number, roomSource?: GridSource) => {
    if (qSeen.has(cellRef + code)) return;
    qSeen.add(cellRef + code);
    questions.push({ sheet: s.name, cell: cellRef, code, message, room, allotment, roomSource });
  };

  headers.forEach((h, idx) => {
    const end = idx + 1 < headers.length ? headers[idx + 1]! : Math.max(lastRoomRow, ...ids) + 1;
    const rawName = labelAt(s, h);
    let maxText: string | null = null;
    const nl = rawName.split(/\r?\n/);
    if (nl.length > 1) maxText = nl.slice(1).join(" ").trim() || null;
    if (!maxText) {
      for (const [c, v] of s.rows.get(h) ?? []) if (c > 2 && /maximum|max\s+\d/i.test(v)) { maxText = v; break; }
    }
    const countMatch = /Nr\.?\s*of\.?\s*(\d+)/i.exec(rawName);
    const areaMatch = /(\d+)\s*m[²2]/i.exec(rawName);
    const room: ContractRoom = {
      name: cleanRoomName(rawName),
      raw_name: rawName,
      source: { sheet: s.name, cell: a1(cell(s, h, 1) ? 1 : 2, h) },
      count: countMatch ? Number(countMatch[1]) : null,
      area_m2: areaMatch ? Number(areaMatch[1]) : null,
      max_text: maxText,
      capacity: parseCapacity(maxText),
      sales_status: /ASK\s*&\s*SALE/i.test(rawName) ? "ask_and_sale" : "open",
      periods: base.map((p, j) => {
        // Check if this period matches any of the closed date ranges
        let status: "open" | "closed" | "close_out" | "on_request" | "ask_and_sale" = "open";
        for (const closedRange of closedDateRanges) {
          if (p.from === closedRange.from && p.to === closedRange.to) {
            status = "closed";
            break;
          }
        }
        return {
          from: p.from, to: p.to, header_cells: [...p.header_cells],
          extra_ranges: p.extra_ranges.map(x => ({ ...x, header_cells: [...x.header_cells] })),
          release_days: p.release_days, min_stay: p.min_stay,
          allotment: null,
          status,
          prices: status === "closed" ? {} : {} as Record<string, GridPrice>,
        };
      }),
    };

    const readPrices = (r: number, slug: string) => {
      for (let j = 0; j < room.periods.length; j++) {
        const p = base[j]!;
        const target = room.periods[j]!;
        for (let c = p.startCol; c <= p.endCol; c++) {
          const raw = cell(s, r, c);
          if (!raw) continue;
          const n = numberAt(s, r, c);
          // A closure is evidence from the workbook, not the numerical value of a rate.
          if (target.status === "closed") continue;
          if (isCloseOut(raw)) { target.status = "close_out"; target.prices = {}; continue; }
          if (isOnRequest(raw)) { target.status = "on_request"; target.prices = {}; continue; }
          if (n === null) {
            if (!isStructural(raw) && raw.length <= 40) unread.push({ sheet: s.name, cell: a1(c, r), value: raw });
            continue;
          }
          if (target.status === "close_out" || target.status === "on_request") continue;
          const key = `${slug}:${colName(c)}`;
          target.prices[target.prices[key] ? `${key}:${r}` : key] = { sheet: s.name, cell: a1(c, r), amount: round2(raw), label: labelAt(s, r) };
        }
      }
    };

    // Some files put the first price line on the room-name row itself. Serenity marks that line
    // "(P.P)" (per person) and its "Double" row is 2× the cell, so the slug decides the doubling.
    readPrices(h, /\(P\.?P\.?\)/i.test(rawName) ? "PP" : "ROOM");

    for (let r = h + 1; r < end; r++) {
      const label = labelAt(s, r);
      if (!label) continue;
      if (/^ALLOTMENT\b/i.test(label)) {
        for (let j = 0; j < room.periods.length; j++) {
          const p = base[j]!;
          const n = numberAt(s, r, p.startCol);
          if (n !== null) room.periods[j]!.allotment = { sheet: s.name, cell: a1(p.startCol, r), amount: round2(cell(s, r, p.startCol)) };
        }
        continue;
      }
      if (!isOccupancy(label)) continue;
      const slug = label.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48) || "OCC";
      readPrices(r, slug);
    }
    rooms.push(room);
  });

  // Period-less KONTENJAN numbers are questions, never an allotment.
  for (const r of ids) {
    for (const [c, v] of s.rows.get(r) ?? []) {
      if (!/KONTENJAN/i.test(v)) continue;
      for (const [c2, v2] of s.rows.get(r) ?? []) {
        if (c2 === c) continue;
        const n = numberAt(s, r, c2);
        const nextHeader = headers.indexOf(r + 1);
        const room = nextHeader < 0 ? undefined : rooms[nextHeader];
        if (n !== null) addQuestion(a1(c2, r), "ALLOTMENT_WITHOUT_PERIOD", `KONTENJAN ${v2} has no period -> ask the owner`, room?.name,
          Number.isSafeInteger(n) && n >= 0 && n <= 2147483647 ? n : undefined, room?.source);
      }
    }
  }
  // Add CLOSED_DAYS questions only for notes that couldn't be parsed (no date range extracted)
  for (const r of ids) {
    for (const [c, v] of s.rows.get(r) ?? []) {
      if (/HOTEL WILL BE CLOSED|KAPALI|CLOSED THESE DATES/i.test(v)) {
        const cellRef = a1(c, r);
        if (!closedDaysCells.has(cellRef)) {
          addQuestion(cellRef, "CLOSED_DAYS", v.slice(0, 200));
        }
      }
    }
  }

  const identity = hotelIdentity(s, base, found.headerRow);
  let listedCombinationsSetCapacity: GridSource | undefined;
  for (const [row, cells] of s.rows) for (const [column, value] of cells) {
    if (/accom+odation\s+capacity\s+combinations\s+are\s+presented\s+for\s+each\s+room\s+type/i.test(value)
      && /can\s*not\s+be\s+exceeded\s+with\s+additional\s+pax\s*\/\s*infants/i.test(value))
      listedCombinationsSetCapacity ??= { sheet: s.name, cell: a1(column, row) };
  }

  const not_in_contract: string[] = [];
  if (!base.some(p => p.min_stay !== null)) not_in_contract.push("min_stay");
  if (!identity.currency) not_in_contract.push("currency");
  if (!identity.promotions.some(p => /EARLY BOOKING|ERKEN REZERVASYON|^EB\d/i.test(p.text))) {
    not_in_contract.push("early_booking");
    addQuestion(a1(1, found.headerRow), "EARLY_BOOKING_MISSING", "EB / early booking is referenced but missing from the contract");
  }
  // Payment terms: a bare "Payment" label with no value means the contract omits them.
  let paymentLabelEmpty = false, paymentSeen = false;
  for (const r of ids) {
    const a = cell(s, r, 1) || cell(s, r, 2);
    if (/^PAYMENT\b|^ÖDEME\b/i.test(a)) { const valueCol = cell(s, r, 1) ? 2 : 3; paymentSeen = true; if (!cell(s, r, valueCol)) paymentLabelEmpty = true; }
  }
  if (paymentLabelEmpty) not_in_contract.push("payment_terms");
  if (!paymentSeen) {
    const hasText = ids.some(r => [...(s.rows.get(r) ?? [])].some(([, v]) => /payment|ödeme/i.test(v) && v.length > 10));
    if (!hasText) not_in_contract.push("payment_terms");
  }

  return {
    name: identity.name, region: identity.region, concept: identity.concept,
    currency: identity.currency, market: identity.market, sheet: s.name,
    periods: base.map(p => ({ from: p.from, to: p.to, header_cells: [...p.header_cells], extra_ranges: p.extra_ranges.map(x => ({ ...x, header_cells: [...x.header_cells] })) })),
    rooms, promotions: identity.promotions, markets: identity.markets,
    payment_terms: [], cancellation_terms: [], no_show: [],
    not_in_contract, listedCombinationsSetCapacity,
    unread: unread.map(u => ({ ...u, id: `${u.sheet}!${u.cell}`, text: u.value, resolution: null })),
    questions: questions.map(q => ({
      ...q, id: `${q.sheet}!${q.cell}!${q.code}`, answerType: questionAnswerType(q.code),
      hotel: identity.name, room: q.room ?? null,
    })),
  };
}

export function readContract(file: Buffer): ContractFile {
  const hotels: ContractHotel[] = [];
  const skipped: { sheet: string; reason: string }[] = [];
  const warnings: GridWarning[] = [];
  for (const sheet of parseSheets(file)) {
    const hotel = readSheet(sheet);
    if (hotel) hotels.push(hotel);
  }
  return { hotels, skipped, warnings };
}

/** S1.36: the contract reader's price keys name a column ("DBL:C"), the plan wants an occupancy
 *  key ("dbl"), so one slug is folded to its occupancy name. Unknown labels keep their slug. */
const occupantKey = (slug: string): string => {
  const v = slug.replace(/_+/g, " ").trim();
  if (v === "ROOM") return "room";
  if (/^(?:DBL|DOUBLE)(?: ROOM)?$/.test(v)) return "dbl";
  if (/^(?:SGL|SINGLE|SNG)(?: ROOM)?$/.test(v)) return "sgl";
  if (/^TRIPLE(?: ROOM)?$/.test(v)) return "pax3";
  // A unit's rate is the price of the whole unit for its minimum occupancy, not a 3-adult room
  // price: it keeps its own key so it can serve as the base price, never as a "TRIPLE ROOM" line.
  const unit = /^(\d+) ADULTS?(?: MINIMUM)?(?: UNITE| UNIT)(?: P.*)?$/.exec(v);
  if (unit) return `unit${unit[1]}`;
  if (/^PER PERSON IN (?:UNITE|UNIT)(?: RATE)?$/.test(v)) return "pp_unit";
  // The per-person-in-double cell is the room price ÷ 2. A 24-char label cap can cut "ROOM" to "ROO".
  if (/^(?:P ?P|PER PERSON)(?: IN (?:DBL|DOUBLE)(?: ROO?M?)?(?: PP)?)?$/.test(v)) return "pp_dbl";
  if (/^(?:DBL|DOUBLE) EX_? ?BED$/.test(v)) return "dbl_exb";
  const pax = /^(\d{1,2}) (?:PAX|AD|ADL|ADULTS?)$/.exec(v);
  if (pax && Number(pax[1]) >= 1 && Number(pax[1]) <= 14) return "pax" + pax[1];
  const fixedUnit = /^UNIT (\d{1,2}) PAX$/.exec(v);
  if (fixedUnit && Number(fixedUnit[1]) >= 1 && Number(fixedUnit[1]) <= 14) return "unit" + fixedUnit[1];
  const family = /^(\d+) (?:AD|ADL|ADULT) \+ (\d+) (?:CHD|CHILD)$/.exec(v);
  if (family) return "adl" + family[1] + "_chd_" + family[2];
  return slug.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
};

/** S1.36 -> S1.35 adapter: the contract's own rooms and prices become the grid the plan builder
 *  already uses, so one importer serves every format. Nothing is defaulted: a period without a
 *  price is left out instead of invented. */
export function contractToGrid(file: ContractFile): GridPreview {
  const warnings: GridWarning[] = [...file.warnings];
  const name = (s: string) => (s.split(/\s{3,}|\r?\n/)[0] ?? s).replace(/\s+/g, " ").trim().slice(0, 200);
  const hotels: GridHotel[] = file.hotels.map((h) => {
    const asked: GridQuestion[] = [];
    const roomsWithMissingDouble: Set<string> = new Set();
    const rooms = h.rooms.map((r) => {
        const priceCells = r.periods.flatMap(period => Object.entries(period.prices).flatMap(([key, price]) =>
          [period, ...period.extra_ranges].map(({ from, to }) => ({ from, to,
            combination: { label: price.label || key.split(":")[0] || "" }, amount: price.amount.toFixed(2),
            currency: h.currency, source: { sheet: price.sheet, cell: price.cell },
          }))));
        const priced = r.periods.filter((p) => Object.keys(p.prices).length > 0);
        if (!priced.length) warnings.push({ sheet: r.source.sheet, row: 0, code: "ROOM_WITHOUT_PRICE", message: `${h.name}: ${r.name} has no price in the contract` });
        const pendingDoublePrices: NonNullable<GridRoom["pendingDoublePrices"]> = [];
        const periods = priced.flatMap<GridPeriod>((p) => {
          const words: Record<string, number> = {};
          let explicitlyLargerUnit = false;
          const unitCaps: { max: number; amount: number }[] = [];
          const conflicting = new Set<string>();
          for (const [cellKey, price] of Object.entries(p.prices)) {
            const explicit = price.label && contractOccupancyKey(price.label);
            const k = explicit || occupantKey(cellKey.split(":")[0] ?? "");
            const cap = /^UNIT\s*\(\s*UP TO\s+(\d{1,2})\s*PAX\s*\)$/i.exec(price.label ?? "");
            if (cap && Number(cap[1]) >= 1 && Number(cap[1]) <= 14) unitCaps.push({ max: Number(cap[1]), amount: price.amount });
            if (/^pax(?:[4-9]|1[0-4])$/.test(k)) explicitlyLargerUnit = true;
            if (conflicting.has(k)) continue;
            if (explicit && words[k] !== undefined && words[k] !== price.amount) {
              delete words[k];
              conflicting.add(k);
              continue; // both source cells remain visible, but neither is chosen for sale
            }
            if (words[k] === undefined) words[k] = price.amount;
            // A unit's minimum-occupancy rate is also the price for that many adults.
            const unit = /^unit(\d+)$/.exec(k);
            if (unit && words[`pax${unit[1]}`] === undefined) words[`pax${unit[1]}`] = price.amount;
          }
          for (const { max, amount } of unitCaps) {
            for (let adults = 1; adults <= max; adults++) words[`pax${adults}`] ??= amount;
          }
          const pp = words.pp_dbl !== undefined ? words.pp_dbl * 2 : undefined;
          const unitRate = Object.entries(words).filter(([k]) => /^unit\d+$/.test(k))
            .sort((a, b) => Number(a[0].slice(4)) - Number(b[0].slice(4)))[0]?.[1];
          const dbl = words.dbl ?? pp ?? words.room ?? words.pax2 ?? unitRate;
          const onlyUnit = unitRate !== undefined && words.dbl === undefined && pp === undefined && words.room === undefined && words.pax2 === undefined;
          const period: GridPeriod = {
            from: p.from, to: p.to, extra_ranges: p.extra_ranges.map(x => ({ from: x.from, to: x.to })),
            min_stay: p.min_stay, release_days: p.release_days,
            allotment: p.status === "open" || p.status === "ask_and_sale" ? p.allotment?.amount ?? 0 : 0,
            acceptsDatedAllotment: (p.status === "open" || p.status === "ask_and_sale") && p.allotment === null,
            prices: words,
          };
          // An explicit two-adult row outranks a generic ROOM/base amount.
          if (dbl !== undefined && !onlyUnit) return [{ ...period, prices: { ...words, dbl: words.dbl ?? words.pax2 ?? dbl } }];
          // An explicitly priced larger unit still needs an inventory amount; the amount is not a sellable DBL key.
          if (unitRate !== undefined || explicitlyLargerUnit)
            return [{ ...period, exactOccupancyOnly: true, prices: unitRate === undefined ? words : { ...words, dbl: unitRate } }];
          // An unanswered period is kept with its exact question, never published as a rate.
          const cell = r.source.cell;
          const id = `${r.source.sheet}!${cell}!MISSING_DOUBLE_PRICE!${p.from}..${p.to}`;
          asked.push({ sheet: r.source.sheet, cell, id, code: "MISSING_DOUBLE_PRICE",
            message: `${r.name}: no two-adult price for ${p.from}..${p.to}`,
            answerType: "number", hotel: h.name, room: r.name, from: p.from, to: p.to });
          pendingDoublePrices.push({ questionId: id, period });
          roomsWithMissingDouble.add(r.name);
          return [];
        });
        const rule = h.listedCombinationsSetCapacity;
        // Use the listed bounds only if the contract expressly says these combinations set the limit.
        // Keep S1-375 for unknown sources; the exact nightly price rows still gate every sale.
        const candidates = !r.capacity && rule ? periods.flatMap(period => Object.entries(period.prices)
          .filter(([key, amount]) => amount > 0 && !(period.exactOccupancyOnly && key === "dbl"))
          .flatMap(([key]) => { const parsed = parseOccupancyKey(key); return parsed ? [parsed] : []; })) : [];
        const cells = priceCells.filter(cell => Number(cell.amount) > 0 && (contractOccupancyKey(cell.combination.label)
          || /^(?:(?:SINGLE|SGL|DOUBLE|DBL|TRIPLE)(?: ROOM)?|\d{1,2}\s*(?:PAX|ADL|AD|ADULTS?)|UNIT\s*\(\s*(?:UP TO\s+)?\d{1,2}\s*PAX\s*\))$/i.test(cell.combination.label.trim())));
        const capacity = r.capacity ?? (rule && candidates.length && cells.length ? {
          adults: Math.max(...candidates.map(c => c.adults)),
          children: Math.max(...candidates.map(c => c.children - (c.infants ?? 0))),
          infants: Math.max(...candidates.map(c => c.infants ?? 0)),
        } : null);
        const capacityEvidence = !r.capacity && capacity && rule ? { rule,
          priceCells: [...new Map(cells.map(c => [`${c.source.sheet}!${c.source.cell}`, c.source])).values()],
        } : undefined;
        return { name: r.name, description: r.max_text ?? r.raw_name, max_text: r.max_text, capacity,
          periods, pendingDoublePrices, priceCells, header: { roomCount: r.count, size: r.area_m2, source: r.source, capacityEvidence } };
    });
    return {
      name: name(h.name), region: h.region, concept: h.concept, currency: h.currency, market: h.market, sheet: h.sheet,
      notes: [...h.not_in_contract.map((x) => `not_in_contract:${x}`), ...h.questions.slice(0, 100).map((q) => `${q.code} ${q.message}`)],
      questions: [...h.questions, ...asked], rooms: rooms.filter((r) => r.periods.length > 0 || roomsWithMissingDouble.has(r.name)),
    };
  });
  // A hotel whose rooms all failed to price still keeps its questions: the import must stay open
  // until they are answered, so it cannot be dropped with the unpriced rooms.
  return { hotels: hotels.filter((h) => h.rooms.some((r) => r.periods.length > 0) || (h.questions ?? []).length > 0), skipped: file.skipped, warnings };
}
