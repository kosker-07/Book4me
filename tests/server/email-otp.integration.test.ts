import test,{before,after,beforeEach} from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes,createHash} from "node:crypto";
import type {Server} from "node:http";
import type {AddressInfo} from "node:net";

const skip=!process.env.DATABASE_URL?"DATABASE_URL required":false;
if(skip&&process.env.CI)throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET||="email-otp-test-secret-at-least-32-chars";
process.env.TOTP_ENCRYPTION_KEY||=randomBytes(32).toString("hex");
process.env.TOTP_ENFORCE="true";

let pool:any,server:Server,base:string,dmc:string,sub:string;
let adminId:string,adminEmail:string,subId:string,subEmail:string;

const card={
  "content-type":"application/json",
};
const json=async(r:Response)=>{const t=await r.text();try{return JSON.parse(t)}catch{return {raw:t.slice(0,200)}}};
const post=async(path:string,body:unknown,token?:string)=>{
  const r=await fetch(base+path,{method:"POST",headers:{...card,...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});
  return {status:r.status,body:await json(r),headers:r.headers};
};
const put=async(path:string,body:unknown,token?:string)=>{
  const r=await fetch(base+path,{method:"PUT",headers:{...card,...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});
  return {status:r.status,body:await json(r)};
};
const cookieOf=(h:Headers)=>{const l=h.getSetCookie().find(c=>c.startsWith("b4b_session="));return l?l.split(";")[0]!.slice("b4b_session=".length):null};
const sha=(v:string)=>createHash("sha256").update(v).digest("hex");

const makeUser=async(email:string,role:string,agency:string|null,language:string|null=null)=>{
  const id=randomUUID();
  const {hashPassword}=await import("../../server/security");
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id,language) VALUES($1,$2,$3,$4,$5,$6)",
    [id,email,hashPassword("password-123"),role,agency,language]);
  return id;
};

/** Logs in and returns the pre-auth challenge the OTP routes expect. */
const challengeFor=async(email:string)=>{
  const r=await post("/api/auth/login",{email,password:"password-123"});
  assert.equal(r.status,200);
  assert.equal(r.body.twoFactorRequired,true,"2FA must gate this role");
  assert.equal(r.body.token,undefined,"no session before the second factor");
  assert.ok(r.body.challenge);
  return r.body.challenge as string;
};

/** Newest OTP mail for a user, with the code pulled out of the body. */
const lastCode=async(email:string)=>{
  const r=await pool.query("SELECT subject,text_body,html FROM email_outbox WHERE to_address=$1 ORDER BY created_at DESC, id DESC LIMIT 1",[email]);
  assert.ok(r.rows[0],"the OTP mail must be enqueued");
  const m=/(\d{6})/.exec(r.rows[0].text_body as string);
  assert.ok(m,`the mail text must carry the 6-digit code: ${r.rows[0].text_body}`);
  return {code:m![1],row:r.rows[0] as {subject:string;text_body:string;html:string}};
};

before(async()=>{
  if(skip)return;
  ({pool}=await import("../../server/db"));
  const {default:app}=await import("../../server/app");
  server=app.listen(0);
  base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
  dmc=randomUUID();sub=randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'OTP DMC','master',NULL),($2,'OTP DMC 2','master',NULL)",[dmc,sub]);
  adminEmail=`${randomUUID()}@otp.local`;
  adminId=await makeUser(adminEmail,"master_agency",dmc);
  // The cross-tenant test needs a second gated user; all-roles enforcement (incl. sub-agency) is #918, not #890.
  subEmail=`${randomUUID()}@otp.local`;
  subId=await makeUser(subEmail,"master_agency",sub,"tr");
});
after(async()=>{if(!skip){server.close();await pool.end()}});
beforeEach(async()=>{if(!skip){await pool.query("DELETE FROM email_outbox WHERE to_address IN ($1,$2)",[adminEmail,subEmail]);await pool.query("DELETE FROM email_otp_challenges WHERE user_id IN ($1,$2)",[adminId,subId]);await pool.query("DELETE FROM email_otp_send_claims WHERE user_id IN ($1,$2)",[adminId,subId]);await pool.query("DELETE FROM totp_attempts WHERE user_id IN ($1,$2)",[adminId,subId])}});

test("S1-127 a 6-digit code is mailed, valid 10 minutes, stored only as a hash and never returned", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  const send=await post("/api/auth/2fa/email/send",{challenge});
  assert.equal(send.status,200);
  assert.equal(send.body.code,undefined,"the API must never return the code");
  assert.equal(send.body.expiresIn,600);
  const {code,row}=await lastCode(adminEmail);
  assert.match(code,/^\d{6}$/);
  assert.ok(!JSON.stringify(send.body).includes(code));
  const stored=await pool.query("SELECT code_hash,expires_at,used_at FROM email_otp_challenges WHERE user_id=$1",[adminId]);
  assert.equal(stored.rows.length,1);
  assert.equal(stored.rows[0].code_hash,sha(code));
  assert.ok(!JSON.stringify(stored.rows).includes(code),"only the hash may be stored");
  const ttl=await pool.query("SELECT extract(epoch FROM (expires_at-now()))::int AS s FROM email_otp_challenges WHERE user_id=$1",[adminId]);
  assert.ok(ttl.rows[0].s>540&&ttl.rows[0].s<=600,`ttl was ${ttl.rows[0].s}`);
  const verify=await post("/api/auth/2fa/email/verify",{challenge,code});
  assert.equal(verify.status,200);
  assert.ok(verify.body.token);
  assert.ok(cookieOf(verify.headers),"verify must set the same b4b_session cookie as TOTP");
  const used=await post("/api/auth/2fa/email/verify",{challenge,code});
  assert.equal(used.status,401,"a code is single use");
});

test("S1-127 the sixth wrong attempt invalidates the code", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const fresh=await lastCode(adminEmail);
  const wrong=fresh.code==="000000"?"000001":"000000";
  for(let i=0;i<5;i++){
    const r=await post("/api/auth/2fa/email/verify",{challenge,code:wrong});
    assert.equal(r.status,401);
  }
  const sixth=await post("/api/auth/2fa/email/verify",{challenge,code:wrong});
  assert.equal(sixth.status,401);
  const after=await post("/api/auth/2fa/email/verify",{challenge,code:fresh.code});
  assert.equal(after.status,401,"after the attempt limit even the right code must fail");
  const auditRow=await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1 AND action LIKE 'auth.otp%' ORDER BY id DESC LIMIT 1",[adminId]);
  assert.ok(auditRow.rows.length>0,"OTP attempts must be audited");
});

test("S1-127 resend is limited to once per 60 s and five per hour", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const again=await post("/api/auth/2fa/email/send",{challenge});
  assert.equal(again.status,429);
  assert.equal(again.body.code,"OTP_RESEND_TOO_SOON");
  const age=async()=>{
    await pool.query("UPDATE email_otp_challenges SET created_at=created_at-interval '61 seconds' WHERE user_id=$1",[adminId]);
    await pool.query("UPDATE email_otp_send_claims SET last_sent_at=last_sent_at-interval '61 seconds' WHERE user_id=$1",[adminId]);
  };
  for(let i=2;i<=5;i++){
    await age();
    assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200,`send ${i} of 5`);
  }
  await age();
  const capped=await post("/api/auth/2fa/email/send",{challenge});
  assert.equal(capped.status,429);
  assert.equal(capped.body.code,"OTP_HOURLY_LIMIT");
  const count=await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE to_address=$1",[adminEmail]);
  assert.equal(count.rows[0].n,5,"exactly the five mails inside the hour");
});

test("S1-127 the mail is sent in the user's language", {skip}, async()=>{
  const trEmail=`${randomUUID()}@otp.local`;
  await makeUser(trEmail,"master_agency",dmc,"tr");
  const challenge=await challengeFor(trEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const {row}=await lastCode(trEmail);
  assert.match(row.subject,/doğrulama|kod/i,"Turkish user must get a Turkish subject");
  assert.match(row.text_body,/kod/i);
});

test("S1-127 an unknown mail language falls back to English and Arabic is right-to-left", {skip}, async()=>{
  const {emailOtpCode}=await import("../../server/mail/templates");
  // inherited Object keys must not be treated as a language
  const fallback=emailOtpCode({code:"123456",minutes:10,language:"constructor"});
  assert.match(fallback.subject,/BED4BOOK verification code/,"an unknown language must fall back to English");
  const ar=emailOtpCode({code:"123456",minutes:10,language:"ar"});
  assert.match(ar.html,/dir="rtl"/,"Arabic mail must be right-to-left");
});

test("S1-127 the method-challenge route keeps the login challenge expiry", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  const r=await post("/api/auth/2fa/email/challenge",{challenge});
  assert.equal(r.status,200);
  assert.deepEqual(r.body.methods,["email","totp"]);
  const exp=(t:string)=>JSON.parse(Buffer.from(t.split(".")[0]!,"base64url").toString("utf8")).expires;
  assert.equal(exp(r.body.challenge),exp(challenge),"reissuing the challenge must not extend the pre-auth window");
});

test("S1-127 two concurrent sends cannot both pass the limit", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  const [a,b]=await Promise.all([
    post("/api/auth/2fa/email/send",{challenge}),
    post("/api/auth/2fa/email/send",{challenge}),
  ]);
  assert.deepEqual([a.status,b.status].sort(),[200,429],"exactly one concurrent send wins");
  const count=await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE to_address=$1",[adminEmail]);
  assert.equal(count.rows[0].n,1,"only the winning send enqueues a mail");
});

test("S1-128 a DMC admin logs in with e-mail OTP instead of TOTP", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const {code}=await lastCode(adminEmail);
  const ok=await post("/api/auth/2fa/email/verify",{challenge,code});
  assert.equal(ok.status,200);
  assert.equal(ok.body.user.role,"master_agency");
  const actions=(await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1 ORDER BY id DESC LIMIT 6",[adminId])).rows.map((r:any)=>r.action);
  assert.ok(actions.includes("auth.login"));
  assert.ok(actions.includes("auth.otp_verified"));
});

test("S1-128 switching the second-factor method needs a current verification", {skip}, async()=>{
  const login=await post("/api/auth/login",{email:adminEmail,password:"password-123"});
  const bare=await put("/api/auth/2fa/method",{method:"totp"});
  assert.equal(bare.status,401,"a switch without proof must be refused");
  assert.equal((await put("/api/auth/2fa/method",{method:"totp",challenge:login.body.challenge})).status,401,"a bare password challenge is not proof");
  assert.equal((await post("/api/auth/2fa/email/send",{challenge:login.body.challenge})).status,200);
  const {code}=await lastCode(adminEmail);
  const switched=await put("/api/auth/2fa/method",{method:"email",challenge:login.body.challenge,code});
  assert.equal(switched.status,200);
  const row=await pool.query("SELECT second_factor FROM users WHERE id=$1",[adminId]);
  assert.equal(row.rows[0].second_factor,"email");
  const audited=await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1 AND action='auth.2fa_method_changed' ORDER BY id DESC LIMIT 1",[adminId]);
  assert.equal(audited.rows.length,1);
});

test("S1-128 the method switch locks after five wrong codes", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const {code}=await lastCode(adminEmail);
  const wrong=code==="000000"?"000001":"000000";
  for(let i=0;i<5;i++){
    const r=await put("/api/auth/2fa/method",{method:"email",challenge,code:wrong});
    assert.equal(r.status,401,`wrong attempt ${i+1} is refused`);
  }
  const sixth=await put("/api/auth/2fa/method",{method:"email",challenge,code});
  assert.equal(sixth.status,429,"the sixth attempt is locked even with the right code");
});

test("S1-128 a refused method change does not burn the e-mail code", {skip}, async()=>{
  // A user with no authenticator cannot switch to TOTP; the 409 must come before the code is verified.
  await pool.query("UPDATE users SET totp_enabled=false,second_factor='email' WHERE id=$1",[adminId]);
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const {code}=await lastCode(adminEmail);
  const verifiedBefore=(await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action='auth.otp_verified'",[adminId])).rows[0].n;
  const refused=await put("/api/auth/2fa/method",{method:"totp",challenge,code});
  assert.equal(refused.status,409,"a user with no authenticator cannot switch to TOTP");
  const row=await pool.query("SELECT used_at FROM email_otp_challenges WHERE user_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1",[adminId]);
  assert.equal(row.rows[0].used_at,null,"the refused switch must not consume the code");
  const verifiedAfter=(await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action='auth.otp_verified'",[adminId])).rows[0].n;
  assert.equal(verifiedAfter,verifiedBefore,"the refused switch must not log a verification");
  const ok=await post("/api/auth/2fa/email/verify",{challenge,code});
  assert.equal(ok.status,200,"the same code still works on /email/verify");
});

test("S1-128 recovery codes keep working for an e-mail OTP user", {skip}, async()=>{
  const hashes=JSON.stringify([sha("RECOVERY-ONE"),sha("RECOVERY-TWO")]);
  await pool.query("UPDATE users SET totp_enabled=true,totp_recovery_hashes=$2::jsonb,second_factor='email' WHERE id=$1",[adminId,hashes]);
  const challenge=await challengeFor(adminEmail);
  const ok=await post("/api/auth/2fa/recover",{challenge,recoveryCode:"RECOVERY-ONE"});
  assert.equal(ok.status,200,"recovery must not depend on the chosen method");
  assert.ok(ok.body.token);
  const reused=await post("/api/auth/2fa/recover",{challenge,recoveryCode:"RECOVERY-ONE"});
  assert.equal(reused.status,401);
  await pool.query("UPDATE users SET totp_enabled=false,totp_recovery_hashes='[]'::jsonb WHERE id=$1",[adminId]);
});

test("S1-128 every send, verify and switch is audited", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const {code}=await lastCode(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/verify",{challenge,code})).status,200);
  const actions=(await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1 AND action LIKE 'auth.otp%' ORDER BY id",[adminId])).rows.map((r:any)=>r.action);
  assert.ok(actions.includes("auth.otp_sent"));
  assert.ok(actions.includes("auth.otp_verified"));
});

// S1-046: the second factor must apply the same agency gate as the password step, at the moment it runs.
test("S1-046 an agency closed between the password step and the code step gets no session", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const {code}=await lastCode(adminEmail);
  await pool.query("UPDATE agencies SET active=false WHERE id=$1",[dmc]);
  try {
    const verify=await post("/api/auth/2fa/email/verify",{challenge,code});
    assert.equal(verify.status,401,"a suspended agency ends the login");
    assert.equal(verify.body.token,undefined,"no session token");
    assert.equal(cookieOf(verify.headers),null,"no session cookie");
    assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,401,"a new code is refused too");
  } finally {
    await pool.query("UPDATE agencies SET active=true WHERE id=$1",[dmc]);
  }
});

// The parent-DMC branch of the gate is unreachable for a gated role today: master agencies cannot have a
// parent, and sub_agency is not gated until #932. The check is kept for that follow-up.
test("S1-127 another tenant cannot use the code and the code never reaches the logs", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const {code}=await lastCode(adminEmail);
  const otherChallenge=await challengeFor(subEmail);
  const cross=await post("/api/auth/2fa/email/verify",{challenge:otherChallenge,code});
  assert.equal(cross.status,401,"a code is bound to its own user and challenge");
  const meta=await pool.query("SELECT coalesce(string_agg(after::text,' '),'') AS a FROM audit_logs WHERE entity_id=$1",[adminId]);
  assert.ok(!meta.rows[0].a.includes(code),"the code must never be written to the audit log");
});

/** Holds the challenge row so both requests read it as unused and then queue on the consuming UPDATE. */
const raceOnChallenge=async<T>(userId:string,request:()=>Promise<T>):Promise<T[]>=>{
  const holder=await pool.connect();
  let running:Promise<T[]>|undefined;
  try{
    await holder.query("BEGIN");
    await holder.query("SELECT id FROM email_otp_challenges WHERE user_id=$1 AND used_at IS NULL FOR UPDATE",[userId]);
    running=Promise.all([request(),request()]);
    let waiting=0;
    for(let i=0;i<200&&waiting<2;i++){
      await new Promise(r=>setTimeout(r,25));
      waiting=(await pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'UPDATE email_otp_challenges SET used_at%'`)).rows[0].n;
    }
    assert.equal(waiting,2,"both requests must be waiting on the consuming UPDATE");
  }finally{
    await holder.query("ROLLBACK");
    holder.release();
  }
  return running!;
};

test("S1-127 two concurrent verifies cannot both consume one code", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const {code}=await lastCode(adminEmail);
  const results=await raceOnChallenge(adminId,()=>post("/api/auth/2fa/email/verify",{challenge,code}));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401],"a code is single use even under a race");
});

test("S1-128 two concurrent method switches cannot both consume one code", {skip}, async()=>{
  const challenge=await challengeFor(adminEmail);
  assert.equal((await post("/api/auth/2fa/email/send",{challenge})).status,200);
  const {code}=await lastCode(adminEmail);
  const results=await raceOnChallenge(adminId,()=>put("/api/auth/2fa/method",{challenge,method:"email",code}));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401],"a code is single use even under a race");
});
