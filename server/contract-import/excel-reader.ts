import { inflateRawSync } from "node:zlib";

/** Read a ZIP member without runtime dependencies. Supports stored/deflated OOXML files. */
export function zipMember(zip: Buffer, target: string): Buffer | null {
  let offset = 0;
  while (offset + 30 <= zip.length) {
    if (zip.readUInt32LE(offset) !== 0x04034b50) break;
    const flags = zip.readUInt16LE(offset + 6);
    const method = zip.readUInt16LE(offset + 8);
    const size = zip.readUInt32LE(offset + 18);
    const nameLength = zip.readUInt16LE(offset + 26);
    const extraLength = zip.readUInt16LE(offset + 28);
    const name = zip.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const start = offset + 30 + nameLength + extraLength;
    if (flags & 0x08) throw new Error("ZIP_DATA_DESCRIPTOR_UNSUPPORTED");
    if (start + size > zip.length) throw new Error("INVALID_XLSX");
    if (name === target) {
      if (method === 0) return zip.subarray(start, start + size);
      if (method === 8) return inflateRawSync(zip.subarray(start, start + size), { maxOutputLength: 50 * 1024 * 1024 });
      throw new Error("UNSUPPORTED_ZIP_COMPRESSION");
    }
    offset = start + size;
  }
  return null;
}
const decode=(s:string)=>s.replace(/&(?:amp|lt|gt|quot|apos);/g,m=>({ "&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'"}[m]||m));
const texts=(xml:string)=>[...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>decode(m[1]??""));
export type ContractPreview = {hotel:string;rooms:{name:string;board:string;from:string;to:string;netPrice:string;allotment:number}[];errors:{row:number;field:string;message:string}[]};
export type EventSupplementRow = {hotel:string;name:string;eventDate:string;eventDateTo:string|null;isCompulsory:boolean;adultPrice:number;childPrices:Record<string,number>;boardBasis:string[];errors:{row:number;field:string;message:string}[]};
export function readEventSupplementsPreview(file:Buffer, sheetName:string):{items:EventSupplementRow[];errors:{row:number;field:string;message:string}[]} {
  if(file.length>10*1024*1024)throw Error("FILE_TOO_LARGE");
  if(file.subarray(0,2).toString()!=="PK")throw Error("INVALID_XLSX");
  const wb=zipMember(file,"xl/workbook.xml")?.toString()??"";
  const rels=zipMember(file,"xl/_rels/workbook.xml.rels")?.toString()??"";
  const paths=new Map<string,string>();
  for(const m of rels.matchAll(/<Relationship\b([^>]*?)\/?\s*>/g)){const a=m[1]?? "",t=attr(a,"Target");paths.set(attr(a,"Id"),t.startsWith("/")?t.slice(1):"xl/"+t.replace(/^\.\.\//,""));}
  let sheetPath="";
  for(const m of wb.matchAll(/<sheet\b([^>]*?)\/?\s*>/g)){const a=m[1]?? "",nm=decode(attr(a,"name"));if(nm===sheetName){sheetPath=paths.get(attr(a,"r:id"))?? "";break;}}
  if(!sheetPath)throw Error("SHEET_NOT_FOUND");
  const sheet=zipMember(file,sheetPath);
  if(!sheet)throw Error("UNSUPPORTED_FORMAT");
  const shared=zipMember(file,"xl/sharedStrings.xml");
  const strings=shared?[...shared.toString().matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>texts(m[1]??"").join("")):[];
  const rows=[...sheet.toString().matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)].map((m,i)=>{
   const cells:Record<string,string>={};
   for(const c of (m[2]??"").matchAll(/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g)){
    const ref=/\br="([A-Z]+)\d+"/.exec(c[1]??"")?.[1];if(!ref)continue;
    const raw=/<v>([\s\S]*?)<\/v>/.exec(c[2]||"")?.[1];
    cells[ref]=/\bt="s"/.test(c[1]??"")?strings[Number(raw)]||"":/\bt="inlineStr"/.test(c[1]??"")?texts(c[2]||"").join(""):raw||"";
   }
   return {row:Number(/\br="(\d+)"/.exec(m[1]??"")?.[1]||i+1),cells};
  });
  const first=rows[0];if(!first)throw Error("UNSUPPORTED_FORMAT");
  const headers=Object.entries(first.cells).map(([col,value])=>[col,value.trim().toLowerCase()] as const);
  const aliases:Record<string,string[]>={hotel:["hotel","otel"],name:["name","adı","supplement"],eventDate:["event date","etkinlik tarihi","date"],eventDateTo:["event date to","bitiş tarihi","to"],isCompulsory:["is compulsory","zorunlu","compulsory"],adultPrice:["adult price","yetişkin fiyatı","adult"],childPrices:["child prices","çocuk fiyatları","child"],boardBasis:["board basis","pansiyon","board"]};
  const cols:Record<string,string>={};for(const [field,names] of Object.entries(aliases)){const match=headers.find(([,v])=>names.includes(v));if(match)cols[field]=match[0];}
  if(!cols.hotel||!cols.name)throw Error("UNSUPPORTED_FORMAT");
  const errors:{row:number;field:string;message:string}[]=[],items:EventSupplementRow[]=[];
  for(const row of rows.slice(1)){
   const val=(field:string)=>String(row.cells[cols[field]??""]||"").trim();
   if(!Object.values(row.cells).some(Boolean))continue;
   const re:{row:number;field:string;message:string}[]=[];
   const hotel=val("hotel"),name=val("name"),eventDate=val("eventDate"),eventDateTo=val("eventDateTo")||null;
   const isCompRaw=val("isCompulsory"),adultPriceRaw=val("adultPrice"),childPricesRaw=val("childPrices"),boardBasisRaw=val("boardBasis");
   if(!hotel)re.push({row:row.row,field:"hotel",message:"Required value missing"});
   if(!name)re.push({row:row.row,field:"name",message:"Required value missing"});
   if(!eventDate)re.push({row:row.row,field:"eventDate",message:"Required value missing"});
   else if(!/^\d{4}-\d{2}-\d{2}$/.test(eventDate))re.push({row:row.row,field:"eventDate",message:"Invalid date"});
   if(eventDateTo&&!/^\d{4}-\d{2}-\d{2}$/.test(eventDateTo))re.push({row:row.row,field:"eventDateTo",message:"Invalid date"});
   if(eventDateTo&&eventDate&&eventDateTo<eventDate)re.push({row:row.row,field:"eventDateTo",message:"eventDateTo before eventDate"});
   if(isCompRaw!==""&&!["true","false","1","0"].includes(isCompRaw.toLowerCase()))re.push({row:row.row,field:"isCompulsory",message:"Invalid value"});
   if(!adultPriceRaw)re.push({row:row.row,field:"adultPrice",message:"Required value missing"});
   const adultPrice=Number(adultPriceRaw);if(!Number.isFinite(adultPrice)||adultPrice<0)re.push({row:row.row,field:"adultPrice",message:"Invalid price"});
   let childPrices:Record<string,number>={};
   if(childPricesRaw){try{childPrices=JSON.parse(childPricesRaw);if(typeof childPrices!=="object"||Array.isArray(childPrices))throw Error("invalid");for(const [k,v]of Object.entries(childPrices)){if(!/^\d+_\d+$/.test(k))re.push({row:row.row,field:"childPrices",message:"Invalid key format: "+k});if(typeof v!=="number"||v<0)re.push({row:row.row,field:"childPrices",message:"Invalid value for "+k});}}catch{re.push({row:row.row,field:"childPrices",message:"Invalid JSON"});}}
   let boardBasis:string[]=[];if(boardBasisRaw)boardBasis=boardBasisRaw.split(",").map(b=>b.trim().toUpperCase()).filter(Boolean);
   if(re.length>0)errors.push(...re);else items.push({hotel,name,eventDate,eventDateTo,isCompulsory:isCompRaw.toLowerCase()==="true"||isCompRaw==="1",adultPrice,childPrices,boardBasis,errors:[]});
  }
  return {items,errors};
}
function attr(s:string,k:string):string{return new RegExp("\\b"+k+"=\"([^\"]*)\"").exec(s)?.[1]?? "";}
export function readExcelPreview(file:Buffer):ContractPreview {
 if(file.length>10*1024*1024)throw Error("FILE_TOO_LARGE");
 if(file.subarray(0,2).toString()!=="PK")throw Error("INVALID_XLSX");
 const sheet=zipMember(file,"xl/worksheets/sheet1.xml");
 if(!sheet)throw Error("UNSUPPORTED_FORMAT");
 const shared=zipMember(file,"xl/sharedStrings.xml");
 const strings=shared?[...shared.toString().matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>texts(m[1]??"").join("")):[];
 const rows=[...sheet.toString().matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)].map((m,i)=>{
  const cells:Record<string,string>={};
  for(const c of (m[2]??"").matchAll(/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g)){
   const ref=/\br="([A-Z]+)\d+"/.exec(c[1]??"")?.[1];if(!ref)continue;
   const raw=/<v>([\s\S]*?)<\/v>/.exec(c[2]||"")?.[1];
   cells[ref]=/\bt="s"/.test(c[1]??"")?strings[Number(raw)]||"":/\bt="inlineStr"/.test(c[1]??"")?texts(c[2]||"").join(""):raw||"";
  }
  return {row:Number(/\br="(\d+)"/.exec(m[1]??"")?.[1]||i+1),cells};
 });
 const first=rows[0];if(!first)throw Error("UNSUPPORTED_FORMAT");
 const headers=Object.entries(first.cells).map(([col,value])=>[col,value.trim().toLowerCase()] as const);
 const aliases:Record<string,string[]>={hotel:["hotel","otel"],room:["room","oda"],board:["board","pansiyon"],from:["from","başlangıç"],to:["to","bitiş"],netPrice:["net price","net fiyat"],allotment:["allotment","kontenjan"]};
 const cols:Record<string,string>={};for(const [field,names] of Object.entries(aliases)){const match=headers.find(([,v])=>names.includes(v));if(match)cols[field]=match[0];}
 if(Object.keys(cols).length!==7)throw Error("UNSUPPORTED_FORMAT");
 const errors:ContractPreview["errors"]=[],out:ContractPreview["rooms"]=[];
 let hotel="";for(const row of rows.slice(1)){
  const val=(field:string)=>String(row.cells[cols[field]??""]||"").trim();
  if(!Object.values(row.cells).some(Boolean))continue;
  hotel ||=val("hotel");
  for(const field of ["hotel","room","board","from","to","netPrice","allotment"])if(!val(field))errors.push({row:row.row,field,message:"Required value missing"});
  if(!/^\d+(?:\.\d{1,2})?$/.test(val("netPrice")))errors.push({row:row.row,field:"netPrice",message:"Invalid price"});
  if(!/^\d+$/.test(val("allotment")))errors.push({row:row.row,field:"allotment",message:"Invalid allotment"});
  out.push({name:val("room"),board:val("board"),from:val("from"),to:val("to"),netPrice:val("netPrice"),allotment:Number(val("allotment"))});
 }
 return {hotel,rooms:out,errors};
}
