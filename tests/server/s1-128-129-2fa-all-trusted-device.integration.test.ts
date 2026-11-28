// S1-128 / S1-129 — 2FA is mandatory for every role, and a verified device skips the second step for 72 h.
import test,{before,after} from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes,createHash} from "node:crypto";
import type {Server} from "node:http";
import type {AddressInfo} from "node:net";

const skip=!process.env.DATABASE_URL?"DATABASE_URL required":false;
if(skip&&process.env.CI)throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET||="s1-128-129-test-secret-at-least-32-chars";
process.env.TOTP_ENCRYPTION_KEY||=randomBytes(32).toString("hex");
process.env.TOTP_ENFORCE="true";

const DEVICE_COOKIE="b4b_2fa_device";
const DEVICE_TTL_SECONDS=72*60*60;

let pool:any,server:Server,base:string;
const users:string[]=[];
const agencies:string[]=[];
const sha=(v:string)=>createHash("sha256").update(v).digest("hex");

const json=async(r:Response)=>{const t=await r.text();try{return JSON.parse(t)}catch{return {raw:t.slice(0,300)}}};
const post=async(path:string,body:unknown,token?:string,cookie?:string,extra?:Record<string,string>)=>{
  const r=await fetch(base+path,{method:"POST",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{}),...(cookie?{cookie}:{}),...extra},body:JSON.stringify(body)});
  return {status:r.status,body:await json(r),headers:r.headers};
};
const put=async(path:string,body:unknown,token?:string)=>{
  const r=await fetch(base+path,{method:"PUT",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});
  return {status:r.status,body:await json(r),headers:r.headers};
};
const patch=async(path:string,body:unknown,token?:string)=>{
  const r=await fetch(base+path,{method:"PATCH",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});
  return {status:r.status,body:await json(r),headers:r.headers};
};
const setCookie=(h:Headers,name:string)=>h.getSetCookie().find(c=>c.startsWith(name+"="))??null;
const cookieValue=(h:Headers,name:string)=>{const c=setCookie(h,name);return c?c.split(";")[0]!.slice(name.length+1):null};
const sessionCookie=(h:Headers)=>cookieValue(h,"b4b_session");

const makeUser=async(role:string,agencyId:string|null,password="password-123")=>{
  const id=randomUUID(),email=id+"@s1128.local";
  const {hashPassword}=await import("../../server/security");
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
    [id,email,hashPassword(password),role,agencyId]);
  users.push(id);
  return {id,email,password};
};
const makeAgency=async(type:string,parent:string|null)=>{
  const id=randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)",
    [id,`S1128 ${type} ${id.slice(0,6)}`,type,parent]);
  agencies.push(id);
  return id;
};

/** Password step: the login must be gated and must not hand out a session. */
const challengeFor=async(u:{email:string,password:string})=>{
  const r=await post("/api/auth/login",{email:u.email,password:u.password});
  assert.equal(r.status,200);
  assert.equal(r.body.twoFactorRequired,true,`2FA must gate ${u.email}`);
  assert.equal(r.body.token,undefined,"no session before the second factor");
  assert.ok(r.body.challenge);
  return {challenge:r.body.challenge as string,login:r};
};

/** Full enrol + verify; returns the trusted-device cookie and the session response. */
const enrolAndVerify=async(u:{email:string,password:string})=>{
  const {challenge}=await challengeFor(u);
  const enrol=await post("/api/auth/2fa/enrol",{challenge});
  assert.equal(enrol.status,200);
  const {totp}=await import("../../server/totp-routes");
  const verify=await post("/api/auth/2fa/verify",{challenge,code:totp(enrol.body.secret)});
  assert.equal(verify.status,200);
  assert.ok(verify.body.token);
  return {secret:enrol.body.secret as string,recoveryCodes:verify.body.recoveryCodes as string[],device:cookieValue(verify.headers,DEVICE_COOKIE),response:verify};
};

before(async()=>{
  if(skip)return;
  ({pool}=await import("../../server/db"));
  const {default:app}=await import("../../server/app");
  server=app.listen(0);
  base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
});
after(async()=>{if(skip)return;server.close();await pool.end()});

test("S1-128a a sub_agency user without 2FA is refused a session", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const sub=await makeAgency("sub",dmc);
  const u=await makeUser("sub_agency",sub);
  const r=await post("/api/auth/login",{email:u.email,password:u.password});
  assert.equal(r.status,200);
  assert.equal(r.body.twoFactorRequired,true,"S1-128: every role, including sub-agency, needs 2FA");
  assert.equal(r.body.token,undefined);
  assert.equal(setCookie(r.headers,"b4b_session"),null,"no session cookie before the second step");
});

test("S1-128b a sub_agency user can complete TOTP and then log in", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const sub=await makeAgency("sub",dmc);
  const u=await makeUser("sub_agency",sub);
  const {response}=await enrolAndVerify(u);
  assert.ok(response.body.token);
  const again=await post("/api/auth/login",{email:u.email,password:u.password});
  assert.equal(again.body.twoFactorRequired,true,"the second step still applies without a trusted device");
  const row=await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1 ORDER BY id DESC LIMIT 1",[u.id]);
  assert.equal(row.rows[0].action,"auth.password_verified");
});

test("S1-128c operator, DMC and sub-agency roles are all gated", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const sub=await makeAgency("sub",dmc);
  const op=await makeUser("system_admin",null);
  const back=await makeUser("back_office",null);
  const master=await makeUser("master_agency",dmc);
  const child=await makeUser("sub_agency",sub);
  for(const u of [op,back,master,child]){
    const r=await post("/api/auth/login",{email:u.email,password:u.password});
    assert.equal(r.body.twoFactorRequired,true,`${u.email} must be gated`);
    assert.equal(r.body.token,undefined);
  }
});

test("S1-129a verify issues an HttpOnly 72 h device cookie and stores only its hash", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  const {device,response}=await enrolAndVerify(u);
  assert.ok(device,"verify must set the trusted-device cookie");
  const raw=setCookie(response.headers,DEVICE_COOKIE)!;
  assert.match(raw,/HttpOnly/i);
  assert.match(raw,/SameSite=Strict/i);
  assert.doesNotMatch(raw,/; Secure/,"plain http must not mark the device cookie Secure");
  // Over TLS the same route must mark the cookie Secure; the header is the only trusted signal here.
  const httpsUser=await makeUser("master_agency",dmc);
  const httpsChallenge=(await challengeFor(httpsUser)).challenge;
  const httpsEnrol=await post("/api/auth/2fa/enrol",{challenge:httpsChallenge});
  const {totp:totpCode}=await import("../../server/totp-routes");
  const httpsVerify=await post("/api/auth/2fa/verify",{challenge:httpsChallenge,code:totpCode(httpsEnrol.body.secret)},
    undefined,undefined,{"x-forwarded-proto":"https"});
  assert.equal(httpsVerify.status,200);
  assert.match(setCookie(httpsVerify.headers,DEVICE_COOKIE)!,/; Secure/);
  const maxAge=Number(/Max-Age=(\d+)/i.exec(raw)?.[1]);
  assert.equal(maxAge,DEVICE_TTL_SECONDS,"72 h trusted device");
  const stored=await pool.query("SELECT device_hash,expires_at FROM trusted_devices WHERE user_id=$1",[u.id]);
  assert.equal(stored.rows.length,1);
  assert.notEqual(stored.rows[0].device_hash,device,"the cookie token must not be stored in clear");
  assert.ok(!JSON.stringify(stored.rows).includes(device),"only a hash may be stored");
  const ttl=await pool.query("SELECT extract(epoch FROM (expires_at-now()))::int AS s FROM trusted_devices WHERE user_id=$1",[u.id]);
  assert.ok(ttl.rows[0].s>DEVICE_TTL_SECONDS-120&&ttl.rows[0].s<=DEVICE_TTL_SECONDS,`ttl was ${ttl.rows[0].s}`);
  assert.equal(response.body.deviceToken,undefined,"the device token is never in an API body");
});

test("S1-129b a valid device skips the second step and is audited", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(u);
  const login=await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(login.status,200);
  assert.equal(login.body.twoFactorRequired,undefined,"a trusted device skips the second step");
  assert.ok(login.body.token);
  assert.ok(sessionCookie(login.headers),"the browser session is set");
  const audit=await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1 AND action='auth.trusted_device_used'",[u.id]);
  assert.equal(audit.rowCount,1,"skipping the second step must be audited");
});

test("S1-129c an expired device no longer skips the second step", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(u);
  await pool.query("UPDATE trusted_devices SET expires_at=now()-interval '1 second' WHERE user_id=$1",[u.id]);
  const login=await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(login.body.twoFactorRequired,true,"after 72 h the second step is required again");
  assert.equal(login.body.token,undefined);
});

test("S1-129d a forged or unknown device cookie cannot skip the second step", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  await enrolAndVerify(u);
  for(const forged of ["x.y","",Buffer.from(JSON.stringify({u:u.id,v:0,n:"forged"})).toString("base64url")+".bad"]){
    const login=await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${forged}`);
    assert.equal(login.body.twoFactorRequired,true,`forged cookie ${forged} must not pass`);
  }
});

test("S1-129n a non-ASCII or malformed signature returns false and never throws", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(u);
  const payload=device!.split(".")[0]!;
  const forged=[
    // same character length as a base64url HMAC (43), but twice the UTF-8 byte length
    `${payload}.${"ü".repeat(43)}`,
    `${payload}.${"é".repeat(43)}`,
    `${payload}.${"A".repeat(43)}`,
    "!!!.not-a-signature",
  ];
  for(const cookie of forged){
    const login=await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${cookie}`);
    assert.notEqual(login.status,500,`malformed cookie must not throw: ${cookie.slice(-8)}`);
    assert.equal(login.body.twoFactorRequired,true,`malformed cookie must not pass: ${cookie.slice(-8)}`);
  }
});

test("S1-129e password change revokes the trusted device", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(u);
  const login=await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${device}`);
  const token=login.body.token as string;
  const changed=await post("/api/auth/change-password",{currentPassword:u.password,newPassword:"new-password-456"},token);
  assert.equal(changed.status,200);
  const after=await post("/api/auth/login",{email:u.email,password:"new-password-456"},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(after.body.twoFactorRequired,true,"a password change forces a new second step");
  assert.equal(after.body.token,undefined);
});

test("S1-129f logout revokes the trusted device", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(u);
  const login=await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${device}`);
  const token=login.body.token as string;
  assert.equal((await post("/api/auth/logout",{},token)).status,200);
  const after=await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(after.body.twoFactorRequired,true,"logout-all forces a new second step");
});

test("S1-129g an admin password reset revokes the trusted device", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const target=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(target);
  const operator=await makeUser("system_admin",null);
  const {response}=await enrolAndVerify(operator);
  const opToken=response.body.token as string;
  const reset=await post(`/api/admin/users/${target.id}/reset-password`,{},opToken);
  assert.equal(reset.status,200);
  const after=await post("/api/auth/login",{email:target.email,password:reset.body.temporaryPassword},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(after.body.twoFactorRequired,true,"an admin reset forces a new second step");
});

test("S1-129h switching the 2FA method revokes the trusted device", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  const {secret,device}=await enrolAndVerify(u);
  const {challenge}=await challengeFor(u);
  const {totp}=await import("../../server/totp-routes");
  const switched=await put("/api/auth/2fa/method",{challenge,method:"email",code:totp(secret)});
  assert.equal(switched.status,200);
  const stored=await pool.query("SELECT count(*)::int AS n FROM trusted_devices WHERE user_id=$1",[u.id]);
  assert.equal(stored.rows[0].n,0,"a method change revokes devices");
  const after=await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(after.body.twoFactorRequired,true);
});

test("S1-129i an e-mail OTP verify also issues a trusted device", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  await pool.query("UPDATE users SET second_factor='email' WHERE id=$1",[u.id]);
  const {challenge}=await challengeFor(u);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const mail=await pool.query("SELECT text_body FROM email_outbox WHERE to_address=$1 ORDER BY created_at DESC,id DESC LIMIT 1",[u.email]);
  const code=/(\d{6})/.exec(mail.rows[0].text_body as string)![1];
  const verify=await post("/api/auth/2fa/email/verify",{challenge,code});
  assert.equal(verify.status,200);
  const device=cookieValue(verify.headers,DEVICE_COOKIE);
  assert.ok(device,"e-mail OTP verify must set the trusted-device cookie");
  const login=await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(login.body.twoFactorRequired,undefined,"the device skips the second step for the e-mail method too");
  assert.ok(login.body.token);
});

test("S1-129k suspending a user or its agency revokes the trusted devices", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const target=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(target);
  const operator=await makeUser("system_admin",null);
  const {response}=await enrolAndVerify(operator);
  const opToken=response.body.token as string;
  const suspended=await patch(`/api/admin/users/${target.id}`,{active:false},opToken);
  assert.equal(suspended.status,200);
  const rows=await pool.query("SELECT count(*)::int AS n FROM trusted_devices WHERE user_id=$1",[target.id]);
  assert.equal(rows.rows[0].n,0,"a suspension must revoke the trusted devices");
  assert.equal((await patch(`/api/admin/users/${target.id}`,{active:true},opToken)).status,200);
  const after=await post("/api/auth/login",{email:target.email,password:target.password},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(after.body.twoFactorRequired,true,"a reactivated account must ask for the second step again");
  assert.equal(after.body.token,undefined);
  // A suspended agency must revoke its users' devices too, in the same transaction as the session revoke.
  const agency=await makeAgency("master",null);
  const member=await makeUser("master_agency",agency);
  await enrolAndVerify(member);
  assert.equal((await post(`/api/admin/agencies/${agency}/suspend`,{reason:"S1-129k test"},opToken)).status,200);
  const agencyRows=await pool.query("SELECT count(*)::int AS n FROM trusted_devices WHERE user_id=$1",[member.id]);
  assert.equal(agencyRows.rows[0].n,0,"an agency suspension must revoke its users' devices");
  assert.equal((await post(`/api/admin/agencies/${agency}/resume`,{},opToken)).status,200);
  const memberLogin=await post("/api/auth/login",{email:member.email,password:member.password});
  assert.equal(memberLogin.body.twoFactorRequired,true,"a resumed agency user must still do the second step");
});

test("S1-129l user A's device cookie never skips user B's second step", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const a=await makeUser("master_agency",dmc);
  const b=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(a);
  assert.ok(device);
  const login=await post("/api/auth/login",{email:b.email,password:b.password},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(login.body.twoFactorRequired,true,"trust must never move to another user");
  assert.equal(login.body.token,undefined,"no session for user B");
});

test("S1-129m an admin 2FA disable revokes the trusted device", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const target=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(target);
  const operator=await makeUser("system_admin",null);
  const {response}=await enrolAndVerify(operator);
  const disabled=await post(`/api/admin/users/${target.id}/2fa/disable`,{},response.body.token as string);
  assert.equal(disabled.status,200);
  const rows=await pool.query("SELECT count(*)::int AS n FROM trusted_devices WHERE user_id=$1",[target.id]);
  assert.equal(rows.rows[0].n,0,"an admin 2FA disable must revoke the trusted devices");
  const after=await post("/api/auth/login",{email:target.email,password:target.password},undefined,`${DEVICE_COOKIE}=${device}`);
  assert.equal(after.body.twoFactorRequired,true);
  assert.equal(after.body.enrolRequired,true,"the admin disable also removed the authenticator");
});

test("S1-129j the device token never reaches the audit log or a response body", {skip}, async()=>{
  const dmc=await makeAgency("master",null);
  const u=await makeUser("master_agency",dmc);
  const {device}=await enrolAndVerify(u);
  await post("/api/auth/login",{email:u.email,password:u.password},undefined,`${DEVICE_COOKIE}=${device}`);
  const logs=await pool.query("SELECT COALESCE(before::text,'')||COALESCE(after::text,'')||COALESCE(user_agent,'')||COALESCE(request_id,'') AS blob FROM audit_logs WHERE entity_id=$1",[u.id]);
  assert.ok(!JSON.stringify(logs.rows).includes(device),"the device token must never be audited");
  assert.ok(!JSON.stringify(logs.rows).includes(sha(device)),"nor its hash");
});
