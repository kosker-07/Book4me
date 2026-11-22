import test,{before,after,beforeEach} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import type {Server} from "node:http";
import type {AddressInfo} from "node:net";
const skip=!process.env.DATABASE_URL?"DATABASE_URL required":false;
if(skip&&process.env.CI)throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET||="f5b-user-list-test-secret-at-least-32";
let pool:any,server:Server,base:string;
let dmcA:string,dmcB:string,subAToken:string,operator:string;
let aAdmin:string,aSub:string,aInactive:string,bAdmin:string,bSub:string,opId:string;
async function call(path:string,token:string,method="GET",body?:unknown){
 const r=await fetch(base+path,{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
 const raw=await r.text();let json:any;try{json=JSON.parse(raw)}catch{json=raw}
 return {status:r.status,body:json};
}
before(async()=>{if(skip)return;({pool}=await import("../../server/db"));const {default:app}=await import("../../server/app");server=app.listen(0);base="http://127.0.0.1:"+(server.address() as AddressInfo).port});
after(async()=>{if(!skip){server.close();await pool.end()}});
beforeEach(async()=>{
 if(skip)return;
 const {hashPassword,issueSession}=await import("../../server/security");
 await pool.query("TRUNCATE agencies,users CASCADE");
 const a=randomUUID(),b=randomUUID(),sa=randomUUID(),sb=randomUUID();
 for(const [id,name,type,parent] of [[a,"A DMC","master",null],[b,"B DMC","master",null],[sa,"A Sub","sub",a],[sb,"B Sub","sub",b]])
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)",[id,name,type,parent]);
 aAdmin=randomUUID();aSub=randomUUID();aInactive=randomUUID();bAdmin=randomUUID();bSub=randomUUID();opId=randomUUID();
 for(const [id,email,role,agency,active] of [
  [aAdmin,"a-admin@f5b.local","master_agency",a,true],
  [aSub,"a-sub@f5b.local","sub_agency",sa,true],
  [aInactive,"a-inactive@f5b.local","sub_agency",sa,false],
  [bAdmin,"b-admin@f5b.local","master_agency",b,true],
  [bSub,"b-sub@f5b.local","sub_agency",sb,true],
  [opId,"operator@f5b.local","system_admin",null,true]
 ])await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id,active) VALUES($1,$2,$3,$4,$5,$6)",[id,email,hashPassword("test-password-123"),role,agency,active]);
 dmcA=issueSession({sub:aAdmin,role:"master_agency",agencyId:a,ver:0},process.env.SESSION_SECRET!);
 dmcB=issueSession({sub:bAdmin,role:"master_agency",agencyId:b,ver:0},process.env.SESSION_SECRET!);
 subAToken=issueSession({sub:aSub,role:"sub_agency",agencyId:sa,ver:0},process.env.SESSION_SECRET!);
 operator=issueSession({sub:opId,role:"system_admin",agencyId:null,ver:0},process.env.SESSION_SECRET!);
});
test("S1-123-L1 DMC A lists own users and own sub-agency users only",{skip},async()=>{
 const r=await call("/api/dmc/users",dmcA);
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.deepEqual(r.body.items.map((u:any)=>u.id),[aAdmin,aSub]);
 const [own,sub]=r.body.items;
 assert.equal(own.role,"master_agency");assert.equal(own.agencyName,"A DMC");
 assert.equal(sub.role,"sub_agency");assert.equal(sub.agencyName,"A Sub");
 assert.equal(own.email,"a-admin@f5b.local");
});
test("S1-123-L2 DMC B users, operator and inactive users are absent",{skip},async()=>{
 const r=await call("/api/dmc/users",dmcA);
 assert.equal(r.status,200);
 const ids=new Set(r.body.items.map((u:any)=>u.id));
 for(const id of [bAdmin,bSub,opId,aInactive])assert.equal(ids.has(id),false,"leaked user "+id);
 const b=await call("/api/dmc/users",dmcB);
 assert.deepEqual(b.body.items.map((u:any)=>u.id),[bAdmin,bSub]);
});
test("S1-123-L3 sub-agency and operator tokens are forbidden",{skip},async()=>{
 const sub=await call("/api/dmc/users",subAToken);
 assert.equal(sub.status,403);
 const op=await call("/api/dmc/users",operator);
 assert.equal(op.status,403);
});
test("S1-123-L4 payload carries no secret fields",{skip},async()=>{
 const r=await call("/api/dmc/users",dmcA);
 assert.equal(r.status,200);
 for(const item of r.body.items){
  assert.deepEqual(Object.keys(item).sort(),["agencyId","agencyName","email","forcePasswordChange","id","name","role"]);
 }
 const raw=JSON.stringify(r.body);
 for(const leak of ["password_hash","passwordHash","token_version","tokenVersion","totp","secret"])assert.equal(raw.includes(leak),false,"payload leaked "+leak);
});
test("S1-123-L5 every listed id is accepted by reset-password, foreign id is 404",{skip},async()=>{
 const r=await call("/api/dmc/users",dmcA);
 assert.equal(r.status,200);
 const foreign=await call("/api/dmc/users/"+bAdmin+"/reset-password",dmcA,"POST",{});
 const missing=await call("/api/dmc/users/"+randomUUID()+"/reset-password",dmcA,"POST",{});
 assert.equal(foreign.status,404);assert.deepEqual(foreign,missing);
 // Resetting your own user revokes your session and demands a password change, so
 // the caller's own row is reset last.
 const ordered=[...r.body.items].sort((x:any,y:any)=>Number(x.id===aAdmin)-Number(y.id===aAdmin));
 for(const item of ordered){
  const reset=await call("/api/dmc/users/"+item.id+"/reset-password",dmcA,"POST",{});
  assert.equal(reset.status,200,"listed id "+item.email+" must be resettable");
  assert.equal(reset.body.forcePasswordChange,true);
 }
});
test("S1-123-L6 search filters on email and rejects overlong input",{skip},async()=>{
 const r=await call("/api/dmc/users?search=  a-sub  ",dmcA);
 assert.equal(r.status,200);
 assert.deepEqual(r.body.items.map((u:any)=>u.id),[aSub]);
 const none=await call("/api/dmc/users?search=does-not-exist",dmcA);
 assert.deepEqual(none.body.items,[]);
 const long=await call("/api/dmc/users?search="+"x".repeat(101),dmcA);
 assert.equal(long.status,400);assert.equal(long.body.error,"INVALID_FILTER");
});
