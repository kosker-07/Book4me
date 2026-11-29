import { inflateRawSync } from "node:zlib";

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
};
export type GridRoom = { name: string; periods: GridPeriod[] };
export type GridHotel = { name: string; region: string; concept: string; currency: string; market: string; sheet: string; notes: string[]; rooms: GridRoom[] };
export type GridPreview = { hotels: GridHotel[]; skipped: {sheet:string;reason:string}[]; warnings: GridWarning[] };
type Sheet = { name:string; rows:Map<number,Map<number,string>> };
type SheetPeriod = Omit<GridPeriod, "allotment" | "prices"> & { col: number };
const decode=(s:string)=>s.replace(/&(?:amp|lt|gt|quot|apos);/g,m=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'"}[m]??m));
const texts=(s:string)=>[...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>decode(m[1]??"")).join("");
const attr=(s:string,k:string)=>new RegExp("\\b"+k+"=\"([^\"]*)\"").exec(s)?.[1]??"";
function entries(file:Buffer):Map<string,Buffer>{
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
  }result.push({name,rows});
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
  const room: GridRoom = {
   name: cell(s, start, 1),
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
    if(median>0&&(n>3*median||n*3<median))warnings.push({sheet:s.name,row:r,code:"PRICE_OUTLIER",message:label+": "+n});
   }
  }for(const p of room.periods){
   if(p.prices.dbl===undefined&&p.prices.pax2===undefined&&p.prices.room===undefined)
    warnings.push({sheet:s.name,row:start,code:"NO_BASE_PRICE",message:room.name+": dbl/pax2/room fiyatı bulunamadı"});
  }rooms.push(room);
 }return {name,region,concept,currency,market:market.trim(),sheet:s.name,notes,rooms};
}
export function readGridPreview(file:Buffer):GridPreview{
 const warnings:GridWarning[]=[],hotels:GridHotel[]=[],skipped:GridPreview["skipped"]=[];
 for(const s of parseSheets(file)){const hotel=parse(s,warnings);if(hotel)hotels.push(hotel);else skipped.push({sheet:s.name,reason:"Oda bloğu veya dönem bulunamadı"});}
 return {hotels,skipped,warnings};
}

// --- S1.36 layout-free contract read ---------------------------------------------------------
// Every value keeps the sheet and cell it came from. A field the contract does not have is listed
// in not_in_contract instead of taking a default; anything ambiguous becomes a question.
export type GridSource = { sheet: string; cell: string };
export type GridPrice = GridSource & { amount: number };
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
  unread: (GridSource & { value: string })[];
  questions: (GridSource & { code: string; message: string })[];
};
export type ContractFile = { hotels: ContractHotel[]; skipped: { sheet: string; reason: string }[]; warnings: GridWarning[] };
/** S1.36 read of one contract workbook. The layout-free implementation lands in step 2. */
export function readContract(_file: Buffer): ContractFile {
  return { hotels: [], skipped: [], warnings: [] };
}
