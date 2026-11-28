import test,{before,after,beforeEach} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import type {Server} from "node:http";
import type {AddressInfo} from "node:net";
import {APPLICATION_MAX_PER_WINDOW} from "../../server/public-application-routes";

const skip=!process.env.DATABASE_URL?"DATABASE_URL required":false;
if(skip&&process.env.CI)throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET||="site-apply-test-secret-at-least-32-chars";

let pool:any,server:Server,base:string,operator:string,dmc:string,sub:string;
const CORP="https://corporate-site.example";

async function call(path:string,token:string|null,body?:unknown,method="POST",headers:Record<string,string>={}){
 const h:Record<string,string>={"content-type":"application/json",...headers};
 if(token)h.authorization="Bearer "+token;
 const r=await fetch(base+path,{method,headers:h,body:method==="GET"?undefined:JSON.stringify(body??{})});
 const text=await r.text();
 let json:any=null;
 try{json=JSON.parse(text);}catch{}
 return {status:r.status,body:json,text,headers:r.headers};
}

const valid=(over:any={})=>({
 type:"both",
 details:{regions:["Antalya"],monthlyVolume:"50-100",needs:["api"]},
 contact:{company:"Acme Travel",person:"Ada Yilmaz",email:"ada@acme.example"},
 language:"tr",
 ...over
});

before(async()=>{
 if(skip)return;
 ({pool}=await import("../../server/db"));
 const {default:app}=await import("../../server/app");
 server=app.listen(0);
 base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
});
after(async()=>{if(!skip){server.close();await pool.end();}});

beforeEach(async()=>{
 if(skip)return;
 const {hashPassword,issueSession}=await import("../../server/security");
 await pool.query("TRUNCATE public_applications, owner_notifications, agencies, users CASCADE");
 const op=randomUUID(),da=randomUUID(),sa=randomUUID();
 await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,$2,'master')",[da,"Site apply DMC"]);
 await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,'sub',$3)",[sa,"Site apply sub",da]);
 for(const [id,email,role,agency] of [[op,"site-op@f5.local","system_admin",null],[da,"site-dmc@f5.local","master_agency",da],[sa,"site-sub@f5.local","sub_agency",sa]]){
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",[id,email,hashPassword("test-password-123"),role,agency]);
 }
 operator=issueSession({sub:op,role:"system_admin",agencyId:null,ver:0},process.env.SESSION_SECRET!);
 dmc=issueSession({sub:da,role:"master_agency",agencyId:da,ver:0},process.env.SESSION_SECRET!);
 sub=issueSession({sub:sa,role:"sub_agency",agencyId:sa,ver:0},process.env.SESSION_SECRET!);
});

test("SITE-APPLY-T1 a valid application is stored and reaches the operator queue",{skip},async()=>{
 const r=await call("/api/public/applications",null,valid());
 assert.equal(r.status,201,r.text);
 assert.equal(r.body.received,true);
 assert.match(r.body.id,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
 const row=(await pool.query("SELECT type,status,company,person,email,phone,language,details FROM public_applications WHERE id=$1",[r.body.id])).rows[0];
 assert.equal(row.type,"both");
 assert.equal(row.status,"new");
 assert.equal(row.company,"Acme Travel");
 assert.equal(row.person,"Ada Yilmaz");
 assert.deepEqual(row.details.needs,["api"]);
 const n=await pool.query("SELECT kind,summary FROM owner_notifications WHERE event_key=$1",["application:"+r.body.id]);
 assert.equal(n.rowCount,1);
 assert.ok(String(n.rows[0].summary).includes("Acme Travel"));
});

test("SITE-APPLY-T1b a phone-only contact without e-mail is accepted",{skip},async()=>{
 const r=await call("/api/public/applications",null,valid({type:"technology",contact:{company:"Beta",person:"Bora",phone:"+90 555 111 22 33"},language:"en"}));
 assert.equal(r.status,201,r.text);
 const row=(await pool.query("SELECT email,phone,language FROM public_applications WHERE id=$1",[r.body.id])).rows[0];
 assert.equal(row.email,null);
 assert.equal(row.phone,"+90 555 111 22 33");
 assert.equal(row.language,"en");
});

test("SITE-APPLY-T2 bad type, missing contact, unknown language and oversized details answer 400",{skip},async()=>{
 let r=await call("/api/public/applications",null,valid({type:"other"}));
 assert.equal(r.status,400);assert.deepEqual(r.body,{error:"INVALID_INPUT",field:"type"});
 r=await call("/api/public/applications",null,valid({contact:{company:"Acme",person:"Ada"}}));
 assert.equal(r.status,400);assert.deepEqual(r.body,{error:"INVALID_INPUT",field:"contact.email"});
 r=await call("/api/public/applications",null,valid({contact:{company:"Acme",person:"Ada",email:"not-an-email"}}));
 assert.equal(r.status,400);assert.deepEqual(r.body,{error:"INVALID_INPUT",field:"contact.email"});
 r=await call("/api/public/applications",null,valid({contact:{company:"",person:"Ada",email:"ada@acme.example"}}));
 assert.equal(r.status,400);assert.deepEqual(r.body,{error:"INVALID_INPUT",field:"contact.company"});
 r=await call("/api/public/applications",null,valid({language:"fr"}));
 assert.equal(r.status,400);assert.deepEqual(r.body,{error:"INVALID_INPUT",field:"language"});
 r=await call("/api/public/applications",null,valid({details:{regions:Array.from({length:11},(_,i)=>"R"+i)}}));
 assert.equal(r.status,400);assert.deepEqual(r.body,{error:"INVALID_INPUT",field:"details.regions"});
 r=await call("/api/public/applications",null,valid({details:{needs:["fax"]}}));
 assert.equal(r.status,400);assert.deepEqual(r.body,{error:"INVALID_INPUT",field:"details.needs"});
 const count=await pool.query("SELECT count(*)::int AS n FROM public_applications");
 assert.equal(count.rows[0].n,0,"no rejected request may be stored");
});

test("SITE-APPLY-T3 more applications from one IP than the window allows answer 429",{skip},async()=>{
 for(let i=0;i<APPLICATION_MAX_PER_WINDOW;i++){
  const r=await call("/api/public/applications",null,valid());
  assert.equal(r.status,201,`post ${i+1}: ${r.text}`);
 }
 const blocked=await call("/api/public/applications",null,valid());
 assert.equal(blocked.status,429);
 assert.deepEqual(blocked.body,{error:"TOO_MANY_APPLICATIONS"});
 const count=await pool.query("SELECT count(*)::int AS n FROM public_applications");
 assert.equal(count.rows[0].n,APPLICATION_MAX_PER_WINDOW);
});

test("SITE-APPLY-T4 operator list and status change need system_admin and the change is audited",{skip},async()=>{
 const created=await call("/api/public/applications",null,valid());
 const id=created.body.id;

 let g=await call("/api/operator/applications",null,undefined,"GET");
 assert.equal(g.status,401);
 g=await call("/api/operator/applications",dmc,undefined,"GET");
 assert.equal(g.status,403);
 g=await call("/api/operator/applications",sub,undefined,"GET");
 assert.equal(g.status,403);
 g=await call("/api/operator/applications?type=both&status=new",operator,undefined,"GET");
 assert.equal(g.status,200,g.text);
 assert.ok(Array.isArray(g.body.items));
 assert.equal(g.body.items[0].id,id);
 assert.equal(g.body.items[0].type,"both");

 g=await call("/api/operator/applications?status=bogus",operator,undefined,"GET");
 assert.equal(g.status,400);
 assert.deepEqual(g.body,{error:"INVALID_INPUT",field:"status"});

 let p=await call("/api/operator/applications/"+id,sub,{status:"contacted"},"PATCH");
 assert.equal(p.status,403);
 p=await call("/api/operator/applications/"+id,operator,{status:"bogus"},"PATCH");
 assert.equal(p.status,400);
 p=await call("/api/operator/applications/"+randomUUID(),operator,{status:"contacted"},"PATCH");
 assert.equal(p.status,404);
 p=await call("/api/operator/applications/"+id,operator,{status:"contacted",note:"called the customer"},"PATCH");
 assert.equal(p.status,200,p.text);
 assert.equal(p.body.status,"contacted");
 const row=(await pool.query("SELECT status FROM public_applications WHERE id=$1",[id])).rows[0];
 assert.equal(row.status,"contacted");
 const a=await pool.query("SELECT action,before,after FROM audit_logs WHERE entity_id=$1 AND action='application.status_changed'",[id]);
 assert.equal(a.rowCount,1);
 assert.equal(a.rows[0].before.status,"new");
 assert.equal(a.rows[0].after.status,"contacted");
});
test("SITE-APPLY-T4b status change and its audit row land together",{skip},async()=>{
 const created=await call("/api/public/applications",null,valid());
 const id=created.body.id;
 // Make only the audit INSERT fail, so the PATCH must roll its UPDATE back with it.
 await pool.query(`CREATE FUNCTION t4b_fail_audit() RETURNS trigger AS $$
   BEGIN IF NEW.action='application.status_changed' THEN RAISE EXCEPTION 't4b forced audit failure'; END IF; RETURN NEW; END;
   $$ LANGUAGE plpgsql`);
 await pool.query(`CREATE TRIGGER t4b_fail_audit BEFORE INSERT ON audit_logs
   FOR EACH ROW EXECUTE FUNCTION t4b_fail_audit()`);
 try{
  const p=await call("/api/operator/applications/"+id,operator,{status:"contacted",note:"rolled back too"},"PATCH");
  assert.ok(p.status>=500,"failed audit must not answer 2xx, got "+p.status);
  const row=(await pool.query("SELECT status,note FROM public_applications WHERE id=$1",[id])).rows[0];
  assert.equal(row.status,"new","status changed while its audit row was rejected");
  assert.equal(row.note,null,"note changed while its audit row was rejected");
  const a=await pool.query("SELECT 1 FROM audit_logs WHERE entity_id=$1 AND action='application.status_changed'",[id]);
  assert.equal(a.rowCount,0);
 }finally{
  await pool.query("DROP TRIGGER t4b_fail_audit ON audit_logs");
  await pool.query("DROP FUNCTION t4b_fail_audit()");
 }
 const ok=await call("/api/operator/applications/"+id,operator,{status:"contacted",note:"called again"},"PATCH");
 assert.equal(ok.status,200,ok.text);
 const row=(await pool.query("SELECT status,note FROM public_applications WHERE id=$1",[id])).rows[0];
 assert.equal(row.status,"contacted");
 assert.equal(row.note,"called again");
 const a=await pool.query("SELECT 1 FROM audit_logs WHERE entity_id=$1 AND action='application.status_changed'",[id]);
 assert.equal(a.rowCount,1);
});

test("SITE-APPLY-T5 CORS answers only the corporate-site origin and only on the public POST",{skip},async()=>{
 process.env.CORPORATE_SITE_ORIGIN=CORP;
 try{
  let r=await call("/api/public/applications",null,valid(),"POST",{origin:CORP});
  assert.equal(r.status,201,r.text);
  assert.equal(r.headers.get("access-control-allow-origin"),CORP);

  r=await call("/api/public/applications",null,valid(),"POST",{origin:"https://evil.example"});
  assert.equal(r.status,201);
  assert.equal(r.headers.get("access-control-allow-origin"),null);

  r=await call("/health",null,undefined,"GET",{origin:CORP});
  assert.equal(r.headers.get("access-control-allow-origin"),null);

  const pre=await fetch(base+"/api/public/applications",{method:"OPTIONS",headers:{origin:CORP,"access-control-request-method":"POST"}});
  assert.equal(pre.status,204);
  assert.equal(pre.headers.get("access-control-allow-origin"),CORP);
  assert.ok(String(pre.headers.get("access-control-allow-methods")).includes("POST"));
 } finally { delete process.env.CORPORATE_SITE_ORIGIN; }

 const r=await call("/api/public/applications",null,valid(),"POST",{origin:CORP});
 assert.equal(r.headers.get("access-control-allow-origin"),null,"unset env means same-origin only");
});
