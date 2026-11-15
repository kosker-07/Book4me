import test,{before,after} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import type {Server} from "node:http";
import type {AddressInfo} from "node:net";
const skip=!process.env.DATABASE_URL?"DATABASE_URL required":false;
if(skip&&process.env.CI)throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET||="f6-test-secret-at-least-32-characters";
let pool:any,server:Server,base:string;
let op:string,dmc:string,sub:string,foreign:string,ownAgency:string,subAgency:string;
const get=async(path:string,token:string)=>{const r=await fetch(base+path,{headers:{authorization:"Bearer "+token}});return {status:r.status,body:await r.json()}};
before(async()=>{
 if(skip)return;
 ({pool}=await import("../../server/db"));const {default:app}=await import("../../server/app");server=app.listen(0);base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
 const {hashPassword,issueSession}=await import("../../server/security");
 const a=randomUUID(),b=randomUUID(),s=randomUUID();ownAgency=a;subAgency=s;
 await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'F6 own','master'),($2,'F6 other','master')",[a,b]);
 await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'F6 sub','sub',$2)",[s,a]);
 const users=[[randomUUID(),"system_admin",null],[randomUUID(),"master_agency",a],[randomUUID(),"sub_agency",s],[randomUUID(),"master_agency",b]] as const;
 for(const [id,role,agency] of users)await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",[id,id+"@f6.local",hashPassword("test-password-123"),role,agency]);
 [op,dmc,sub,foreign]=users.map(([id,role,agency])=>issueSession({sub:id,role,agencyId:agency,ver:0},process.env.SESSION_SECRET!));
 for(const [id,role,agency] of users)await pool.query("INSERT INTO audit_logs(actor_id,agency_id,action,entity_type,entity_id) VALUES($1,$2,$3,'user',$4)",[id,agency,role+"_f6",id]);
});
after(async()=>{if(!skip){server.close();await pool.end()}});
test("F6 operator sees all actor roles and pagination",{skip},async()=>{
 const r=await get("/api/admin/audit?limit=2&offset=0",op);assert.equal(r.status,200);assert.equal(r.body.items.length,2);assert.ok(r.body.total>=4);
});
test("F6 DMC sees only own master and sub, never operator or foreign",{skip},async()=>{
 const r=await get("/api/dmc/audit?action=master_agency_f6",dmc);assert.equal(r.status,200);
 assert.ok(r.body.items.some((x:any)=>x.agency_id===ownAgency));
 assert.ok(r.body.items.every((x:any)=>x.agency_id===ownAgency));
 const all=await get("/api/dmc/audit",dmc);assert.equal(all.status,200);
 assert.ok(all.body.items.some((x:any)=>x.agency_id===subAgency));
 assert.ok(all.body.items.every((x:any)=>[ownAgency,subAgency].includes(x.agency_id)));
});
test("F6 sub-agency sees only itself",{skip},async()=>{
 const r=await get("/api/agency/audit",sub);assert.equal(r.status,200);
 assert.ok(r.body.items.every((x:any)=>x.agency_id===subAgency));
 assert.ok(r.body.items.some((x:any)=>x.action==="sub_agency_f6"));
});
test("F6 foreign actor filter returns empty, never leaked",{skip},async()=>{
 const {verifySession}=await import("../../server/security");const foreignId=verifySession(foreign,process.env.SESSION_SECRET!)!.sub;
 const r=await get("/api/dmc/audit?actor="+foreignId,dmc);assert.equal(r.status,200);assert.equal(r.body.total,0);assert.deepEqual(r.body.items,[]);
});


test("F6 date range filters records inclusively",{skip},async()=>{
 const day=new Date().toISOString().slice(0,10);
 const r=await get("/api/admin/audit?from="+day+"&to="+day,op);assert.equal(r.status,200);assert.ok(r.body.items.some((x:any)=>x.action==="master_agency_f6"));
 const none=await get("/api/admin/audit?from=2000-01-01&to=2000-01-02",op);assert.equal(none.status,200);assert.equal(none.body.total,0);
});
test("F6 actor filter selects only requested actor",{skip},async()=>{
 const {verifySession}=await import("../../server/security");const id=verifySession(dmc,process.env.SESSION_SECRET!)!.sub;
 const r=await get("/api/admin/audit?actor="+id,op);assert.equal(r.status,200);assert.ok(r.body.items.length>0);assert.ok(r.body.items.every((x:any)=>x.actor_id===id));
});
test("F6 action filter is exact",{skip},async()=>{
 const r=await get("/api/admin/audit?action=sub_agency_f6",op);assert.equal(r.status,200);assert.ok(r.body.items.length>0);assert.ok(r.body.items.every((x:any)=>x.action==="sub_agency_f6"));
});
test("F6 entity filter is exact",{skip},async()=>{
 const r=await get("/api/admin/audit?entity=user",op);assert.equal(r.status,200);assert.ok(r.body.items.length>0);assert.ok(r.body.items.every((x:any)=>x.entity_type==="user"));
});
