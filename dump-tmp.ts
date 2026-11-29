import { readFileSync } from "node:fs";
import { parseSheets } from "./server/contract-import/grid-reader";
const file = process.argv[2]!;
const sheets = parseSheets(readFileSync(file));
for (const s of sheets) {
  console.log("=== SHEET:", s.name, "rows:", s.rows.size);
  const rows = [...s.rows.keys()].sort((a,b)=>a-b);
  for (const r of rows) {
    const cells = s.rows.get(r)!;
    const parts: string[] = [];
    for (const [c, v] of [...cells.entries()].sort((a,b)=>a[0]-b[0])) parts.push(`${colName(c)}=${v.replace(/\n/g,"\\n").slice(0,40)}`);
    console.log(String(r).padStart(3), parts.join(" | ").slice(0, 400));
  }
}
function colName(n:number){let s="";while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26);}return s;}
