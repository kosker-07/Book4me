import test,{before,after,beforeEach} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import type {Server} from "node:http";
import type {AddressInfo} from "node:net";
// S1.1 / S1-002, S1-003 — J16c: tenant-owned admin resources.
// Operator-only distribution rules are deliberately excluded: a DMC receives 403 before lookup.
const skip=!process.env.DATABASE_URL?"DATABASE_URL required":false;
if(skip&&process.env.CI)throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET||="j16c-test-secret-at-least-32-characters";
let pool:any,server:Server,base:string,tA:string,tB:string;
let hotelA:string,hotelB:string,roomB:string,planB:string,contractB:string;
const terms={cancellationPolicy:{freeUntilDays:7,penaltyType:"nights",penaltyValue:1,noShowPenaltyType:"nights",noShowPenaltyValue:1},paymentTerms:{dueDaysBeforeCheckIn:7},salesConditions:{}};
async function call(method:string,path:string,token:string,body?:unknown){
 const r=await fetch(base+path,{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
 const raw=await r.text();let json:unknown;try{json=JSON.parse(raw)}catch{json=raw}
 return {status:r.status,body:json};
}
before(async()=>{if(skip)return;({pool}=await import("../../server/db"));const {default:app}=await import("../../server/app");server=app.listen(0);base="http://127.0.0.1:"+(server.address() as AddressInfo).port});
after(async()=>{if(!skip){server.close();await pool.end()}});
beforeEach(async()=>{
 if(skip)return;
 const {hashPassword,issueSession}=await import("../../server/security");
 await pool.query("TRUNCATE agencies, users CASCADE");
 const a=randomUUID(),b=randomUUID(),ua=randomUUID(),ub=randomUUID();
 for(const [id,name] of [[a,"J16 A"],[b,"J16 B"]])await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,$2,'master')",[id,name]);
 for(const [id,agency,email] of [[ua,a,"j16c-a@local.test"],[ub,b,"j16c-b@local.test"]])await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",[id,email,hashPassword("test-password-123"),agency]);
 tA=issueSession({sub:ua,role:"master_agency",agencyId:a,ver:0},process.env.SESSION_SECRET!);
 tB=issueSession({sub:ub,role:"master_agency",agencyId:b,ver:0},process.env.SESSION_SECRET!);
 const hA=await call("POST","/api/admin/hotels",tA,{name:"A Hotel",location:"Antalya"});
 const hB=await call("POST","/api/admin/hotels",tB,{name:"B Hotel",location:"Antalya"});
 assert.equal(hA.status,201);assert.equal(hB.status,201);
 hotelA=(hA.body as any).id;hotelB=(hB.body as any).id;
 const room=await call("POST",`/api/admin/hotels/${hotelB}/rooms`,tB,{name:"Standard",maxAdults:2,maxChildren:0});
 assert.equal(room.status,201);roomB=(room.body as any).id;
 const plan=await call("POST",`/api/admin/rooms/${roomB}/rate-plans`,tB,{boardName:"RO",currency:"EUR",...terms});
 assert.equal(plan.status,201,JSON.stringify(plan));planB=(plan.body as any).id;
 const contract=await call("POST",`/api/admin/hotels/${hotelB}/contracts`,tB,{code:"J16C_"+randomUUID().slice(0,8).toUpperCase(),name:"J16 Contract",currency:"EUR",validFrom:"2026-01-01",validTo:"2027-12-31",sellerLegalName:"J16 B Seller Ltd",status:"draft"});
 assert.equal(contract.status,201,JSON.stringify(contract));contractB=(contract.body as any).id;
});
const routes=[
 {method:"GET",route:"/api/admin/hotels/:id",id:()=>hotelB},
 {method:"PATCH",route:"/api/admin/hotels/:id",id:()=>hotelB,body:{name:"Updated"}},
 {method:"POST",route:"/api/admin/hotels/:id/rooms",id:()=>hotelB,body:{name:"Suite",maxAdults:2,maxChildren:0}},
 {method:"PATCH",route:"/api/admin/rooms/:id",id:()=>roomB,body:{name:"Updated"}},
 {method:"POST",route:"/api/admin/rooms/:id/rate-plans",id:()=>roomB,body:{boardName:"RO",currency:"EUR",...terms}},
 {method:"GET",route:"/api/admin/hotels/:id/contracts",id:()=>hotelB},
 {method:"GET",route:"/api/admin/contracts/:id",id:()=>contractB},
 {method:"PATCH",route:"/api/admin/contracts/:id",id:()=>contractB,body:{name:"Updated"}}
];
for(const r of routes)test("J16 tenant foreign/missing identical: "+r.method+" "+r.route,{skip},async()=>{
 const id=r.id();assert.ok(id,"fixture missing for "+r.route);
 const foreign=await call(r.method,r.route.replace(":id",id),tA,r.body);
 const missing=await call(r.method,r.route.replace(":id",randomUUID()),tA,r.body);
 assert.equal(foreign.status,404,JSON.stringify(foreign));assert.deepEqual(foreign,missing);assert.deepEqual(foreign.body,{error:"NOT_FOUND"});
 const owner=await call(r.method,r.route.replace(":id",id),tB,r.body);
 assert.notEqual(owner.status,404,"owner positive control "+r.route);
});
test("J16 distribution rule DMC role gate is 403, not tenant 404",{skip},async()=>{
 const a=await call("PATCH","/api/admin/distribution-rules/"+randomUUID(),tA,{active:false});
 assert.equal(a.status,403);
 const d=await call("DELETE","/api/admin/distribution-rules/"+randomUUID(),tA);
 assert.equal(d.status,403);
});
