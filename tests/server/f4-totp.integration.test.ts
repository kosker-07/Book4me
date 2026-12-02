import test,{before,after} from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import type {Server} from "node:http";
import type {AddressInfo} from "node:net";
const skip=!process.env.DATABASE_URL?"DATABASE_URL required":false;
if(skip&&process.env.CI)throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET||="f4-test-secret-at-least-32-characters";
process.env.TOTP_ENCRYPTION_KEY||=randomBytes(32).toString("hex");
let pool:any,server:Server,base:string,email:string;
const post=async(path:string,body:unknown,token?:string)=>{const r=await fetch(base+path,{method:"POST",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}};
before(async()=>{if(skip)return;({pool}=await import("../../server/db"));const {default:app}=await import("../../server/app");server=app.listen(0);base="http://127.0.0.1:"+(server.address() as AddressInfo).port;const {hashPassword}=await import("../../server/security");const id=randomUUID();email=id+"@f4.local";await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES($1,$2,$3,'system_admin')",[id,email,hashPassword("test-password-123")])});
after(async()=>{if(!skip){server.close();await pool.end()}});
test("F4 privileged login requires TOTP; enrol, verify, recovery one-use",{skip},async()=>{
 process.env.TOTP_ENFORCE="true";
 const login=await post("/api/auth/login",{email,password:"test-password-123"});assert.equal(login.status,200);assert.equal(login.body.twoFactorRequired,true);assert.equal(login.body.token,undefined);
 const pw=await pool.query("SELECT action FROM audit_logs WHERE entity_id=(SELECT id::text FROM users WHERE email=$1) ORDER BY id DESC LIMIT 1",[email]);
 assert.equal(pw.rows[0].action,"auth.password_verified");
 const challenge=login.body.challenge;
 const enrol=await post("/api/auth/2fa/enrol",{challenge});assert.equal(enrol.status,200);assert.match(enrol.body.otpauthUri,/otpauth:\/\/totp\//);
 const {totp}=await import("../../server/totp-routes");
 const verify=await post("/api/auth/2fa/verify",{challenge,code:totp(enrol.body.secret)});assert.equal(verify.status,200);assert.ok(verify.body.token);assert.equal(verify.body.recoveryCodes.length,8);
 const done=await pool.query("SELECT action FROM audit_logs WHERE entity_id=(SELECT id::text FROM users WHERE email=$1) AND action='auth.login' ORDER BY id DESC LIMIT 1",[email]);
 assert.equal(done.rows[0]?.action,"auth.login");
 const again=await post("/api/auth/login",{email,password:"test-password-123"});assert.equal(again.body.enrolRequired,false);
 const recovery=await post("/api/auth/2fa/recover",{challenge:again.body.challenge,recoveryCode:verify.body.recoveryCodes[0]});assert.equal(recovery.status,200);
 const reused=await post("/api/auth/2fa/recover",{challenge:again.body.challenge,recoveryCode:verify.body.recoveryCodes[0]});assert.equal(reused.status,401);
 const row=await pool.query("SELECT totp_secret_enc,totp_recovery_hashes FROM users WHERE email=$1",[email]);assert.ok(!row.rows[0].totp_secret_enc.includes(enrol.body.secret));assert.ok(!JSON.stringify(row.rows[0].totp_recovery_hashes).includes(verify.body.recoveryCodes[0]));
});
test("F4 invalid code is rejected and audited in attempt log",{skip},async()=>{
 process.env.TOTP_ENFORCE="true";
 const login=await post("/api/auth/login",{email,password:"test-password-123"});
 const bad=await post("/api/auth/2fa/verify",{challenge:login.body.challenge,code:"not-a-code"});assert.equal(bad.status,401);
 const r=await pool.query("SELECT count(*)::int AS n FROM totp_attempts WHERE NOT success");assert.ok(r.rows[0].n>=1);
});

test("F4 enforcement OFF preserves existing admin login and allows enrolment",{skip},async()=>{
 delete process.env.TOTP_ENFORCE;
 const login=await post("/api/auth/login",{email,password:"test-password-123"});
 assert.equal(login.status,200);assert.ok(login.body.token);assert.equal(login.body.twoFactorRequired,undefined);
 const challenge=await post("/api/auth/2fa/challenge",{},login.body.token);
 assert.equal(challenge.status,200);assert.ok(challenge.body.challenge);
});
test("F4 explicit false does not enforce",{skip},async()=>{
 process.env.TOTP_ENFORCE="false";
 const login=await post("/api/auth/login",{email,password:"test-password-123"});
 assert.equal(login.status,200);assert.ok(login.body.token);
 delete process.env.TOTP_ENFORCE;
});

// S1.12 a damaged stored secret must be a wrong code, not a crash: the route stays 401 and the user can recover.
test("F4 a corrupted stored secret is rejected, not a server error",{skip},async()=>{
 process.env.TOTP_ENFORCE="true";
 const {hashPassword}=await import("../../server/security");
 const {issueTotpChallenge}=await import("../../server/totp-routes");
 const id=randomUUID(),mail=id+"@f4.local";
 await pool.query("INSERT INTO users(id,email,password_hash,role,totp_enabled,totp_secret_enc) VALUES($1,$2,$3,'system_admin',true,'not-a-secret')",
   [id,mail,hashPassword("test-password-123")]);
 const challenge=issueTotpChallenge(id,0);
 const verify=await post("/api/auth/2fa/verify",{challenge,code:"123456"});
 assert.equal(verify.status,401,"a corrupted secret must reject the code, got "+verify.status);
 delete process.env.TOTP_ENFORCE;
});

// S1.12 recovery codes are single-use even when two requests race with the same code: the consume is one
// conditional UPDATE, so the database decides the winner rather than a check-then-write in application code.
test("F4 concurrent recovery with the same code succeeds exactly once",{skip},async()=>{
 process.env.TOTP_ENFORCE="true";
 const {hashPassword}=await import("../../server/security");
 const {createHash}=await import("node:crypto");
 const {issueTotpChallenge}=await import("../../server/totp-routes");
 const id=randomUUID(),mail=id+"@f4.local";
 const code1="code1-"+randomUUID(),code2="code2-"+randomUUID();
 const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
 await pool.query("INSERT INTO users(id,email,password_hash,role,totp_enabled,totp_secret_enc,totp_recovery_hashes) VALUES($1,$2,$3,'system_admin',true,'x.y.z',$4::jsonb)",
   [id,mail,hashPassword("test-password-123"),JSON.stringify([digest(code1),digest(code2)])]);
 const challenge=issueTotpChallenge(id,0);
 const results=await Promise.all([
   post("/api/auth/2fa/recover",{challenge,recoveryCode:code1}),
   post("/api/auth/2fa/recover",{challenge,recoveryCode:code1}),
 ]);
 const ok=results.filter(r=>r.status===200),bad=results.filter(r=>r.status===401);
 assert.equal(ok.length,1,"exactly one concurrent recovery must succeed, got "+JSON.stringify(results.map(r=>r.status)));
 assert.equal(bad.length,1,"the losing request must be rejected, got "+JSON.stringify(results.map(r=>r.status)));
 const row=await pool.query("SELECT totp_recovery_hashes FROM users WHERE id=$1",[id]);
 assert.equal(row.rows[0].totp_recovery_hashes.length,1,"only the used code is removed");
 assert.ok(!row.rows[0].totp_recovery_hashes.includes(digest(code1)));
 assert.ok(row.rows[0].totp_recovery_hashes.includes(digest(code2)),"the unused code stays valid");
 const reused=await post("/api/auth/2fa/recover",{challenge,recoveryCode:code1});
 assert.equal(reused.status,401,"a consumed code stays consumed");
 delete process.env.TOTP_ENFORCE;
});
// S1-046 the TOTP step must re-check the agency, exactly like the e-mail OTP step.
test("S1-046 a closed agency cannot finish the TOTP step",{skip},async()=>{
 process.env.TOTP_ENFORCE="true";
 const {hashPassword}=await import("../../server/security");
 const {totp}=await import("../../server/totp-routes");
 const agency=randomUUID(),id=randomUUID(),mail=id+"@f4.local";
 await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'F4 closed','master')",[agency]);
 await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",[id,mail,hashPassword("test-password-123"),agency]);
 const login=await post("/api/auth/login",{email:mail,password:"test-password-123"});
 assert.equal(login.body.twoFactorRequired,true);
 const enrol=await post("/api/auth/2fa/enrol",{challenge:login.body.challenge});
 assert.equal(enrol.status,200);
 await pool.query("UPDATE agencies SET active=false WHERE id=$1",[agency]);
 const verify=await post("/api/auth/2fa/verify",{challenge:login.body.challenge,code:totp(enrol.body.secret)});
 assert.equal(verify.status,401,"a suspended agency ends the login");
 assert.equal(verify.body.token,undefined,"no session for a closed agency");
 await pool.query("UPDATE agencies SET active=true WHERE id=$1",[agency]);
 delete process.env.TOTP_ENFORCE;
});
test("F4 recovery sets the browser session cookie like verify",{skip},async()=>{
 process.env.TOTP_ENFORCE="true";
 const {hashPassword}=await import("../../server/security");
 const {createHash}=await import("node:crypto");
 const {issueTotpChallenge}=await import("../../server/totp-routes");
 const id=randomUUID(),code="cookie-"+randomUUID();
 const digest=createHash("sha256").update(code).digest("hex");
 await pool.query("INSERT INTO users(id,email,password_hash,role,totp_enabled,totp_secret_enc,totp_recovery_hashes) VALUES($1,$2,$3,'system_admin',true,'x.y.z',$4::jsonb)",
   [id,id+"@f4.local",hashPassword("test-password-123"),JSON.stringify([digest])]);
 const r=await fetch(base+"/api/auth/2fa/recover",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({challenge:issueTotpChallenge(id,0),recoveryCode:code})});
 assert.equal(r.status,200);
 const cookie=r.headers.getSetCookie().find((c:string)=>c.startsWith("b4b_session="));
 assert.ok(cookie,"/recover must issue the same browser session cookie as /verify");
 assert.match(cookie!,/(^|;\s*)HttpOnly/i);
 assert.match(cookie!,/(^|;\s*)SameSite=Strict/i);
 assert.ok((await r.json()).token);
 delete process.env.TOTP_ENFORCE;
});
