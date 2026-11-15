import test,{before,after,beforeEach} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import type {Server} from "node:http";
import type {AddressInfo} from "node:net";
const skip=!process.env.DATABASE_URL?"DATABASE_URL required":false;
if(skip&&process.env.CI)throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET||="f5-reset-test-secret-at-least-32-characters";
let pool:any,server:Server,base:string,operator:string,dmc:string,foreign:string,target:string,targetToken:string;
async function call(path:string,token:string,body:unknown={},method="POST"){
 const r=await fetch(base+path,{method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:method==="GET"?undefined:JSON.stringify(body)});
 return {status:r.status,body:await r.json()};
}
before(async()=>{if(skip)return;({pool}=await import("../../server/db"));const {default:app}=await import("../../server/app");server=app.listen(0);base="http://127.0.0.1:"+(server.address() as AddressInfo).port});
after(async()=>{if(!skip){server.close();await pool.end()}});
beforeEach(async()=>{
 if(skip)return;
 const {hashPassword,issueSession}=await import("../../server/security");
 await pool.query("TRUNCATE agencies,users CASCADE");
 const a=randomUUID(),b=randomUUID(),op=randomUUID(),da=randomUUID(),db=randomUUID();
 for(const [id,name] of [[a,"F5 A"],[b,"F5 B"]])await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,$2,'master')",[id,name]);
 for(const [id,role,agency] of [[op,"system_admin",null],[da,"master_agency",a],[db,"master_agency",b]]){
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",[id,id+"@f5.local",hashPassword("test-password-123"),role,agency]);
 }
 operator=issueSession({sub:op,role:"system_admin",agencyId:null,ver:0},process.env.SESSION_SECRET!);
 dmc=issueSession({sub:da,role:"master_agency",agencyId:a,ver:0},process.env.SESSION_SECRET!);
 target=da;foreign=db;
 targetToken=dmc;
});
test("F5 operator resets DMC admin, revokes sessions and forces password change",{skip},async()=>{
 const r=await call("/api/admin/users/"+target+"/reset-password",operator);
 assert.equal(r.status,200);assert.equal(r.body.oneTime,true);assert.ok(r.body.temporaryPassword.length>=24);
 const old=await call("/api/auth/change-password",targetToken,{currentPassword:"test-password-123",newPassword:"a-new-password-123"});
 assert.equal(old.status,401);
 const login=await call("/api/auth/login",operator,{email:target+"@f5.local",password:r.body.temporaryPassword});
 assert.equal(login.status,200);assert.equal(login.body.user.forcePasswordChange,true);
 const blocked=await call("/api/admin/hotels",login.body.token,{},"GET");
 assert.equal(blocked.status,403);assert.equal(blocked.body.error,"PASSWORD_CHANGE_REQUIRED");
 const changed=await call("/api/auth/change-password",login.body.token,{currentPassword:r.body.temporaryPassword,newPassword:"new-password-123456"});
 assert.equal(changed.status,200);
 const reused=await call("/api/auth/login",operator,{email:target+"@f5.local",password:r.body.temporaryPassword});
 assert.equal(reused.status,401);
});
test("F5 DMC foreign and missing IDs return identical 404",{skip},async()=>{
 const a=await call("/api/dmc/users/"+foreign+"/reset-password",dmc);
 const b=await call("/api/dmc/users/"+randomUUID()+"/reset-password",dmc);
 assert.equal(a.status,404);assert.deepEqual(a,b);assert.deepEqual(a.body,{error:"NOT_FOUND"});
 const own=await call("/api/dmc/users/"+target+"/reset-password",dmc);
 assert.equal(own.status,200);
});
test("F5 audit records reset without temporary password",{skip},async()=>{
 const r=await call("/api/admin/users/"+target+"/reset-password",operator);
 assert.equal(r.status,200);
 const q=await pool.query("SELECT action,after::text AS detail FROM audit_logs WHERE entity_id=$1 AND action='user.password_reset' ORDER BY id DESC LIMIT 1",[target]);
 assert.equal(q.rows[0]?.action,"user.password_reset");
 assert.ok(!String(q.rows[0]?.detail).includes(r.body.temporaryPassword));
});

test("F5-logout temporary password session signs out but still cannot use application APIs",{skip},async()=>{
 const r=await call("/api/admin/users/"+target+"/reset-password",operator);
 assert.equal(r.status,200);
 const login=await call("/api/auth/login",operator,{email:target+"@f5.local",password:r.body.temporaryPassword});
 assert.equal(login.status,200);assert.equal(login.body.user.forcePasswordChange,true);
 const blocked=await call("/api/admin/hotels",login.body.token,{},"GET");
 assert.equal(blocked.status,403);assert.equal(blocked.body.error,"PASSWORD_CHANGE_REQUIRED");
 const out=await call("/api/auth/logout",login.body.token);
 assert.equal(out.status,200);assert.deepEqual(out.body,{ok:true});
 const after=await call("/api/auth/logout",login.body.token);
 assert.equal(after.status,401);
});
