// F4 S1.12 / S1-122 — TOTP challenge, AES-256-GCM secret storage, hashed recovery codes.
import {Router} from "express";
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import {pool,withTransaction} from "./db";
import {authenticate,roles,audit,httpError,AuthedRequest,sessionSecret,setSessionCookie} from "./http";
import {issueSession,BROWSER_SESSION_MAX_SECONDS} from "./security";
import {issueTrustedDevice,revokeTrustedDevices} from "./trusted-device";
export const totpRouter=Router();
// S1-128: the second step is mandatory for every role, including sub-agency users.
const required=(role:string)=>!!role;
const key=()=>{const hex=process.env.TOTP_ENCRYPTION_KEY||"";if(!/^[0-9a-fA-F]{64}$/.test(hex))throw Error("TOTP_ENCRYPTION_KEY must be 32-byte hex");return Buffer.from(hex,"hex")};
const enc=(s:string)=>{const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(),iv);const data=Buffer.concat([cipher.update(s,"utf8"),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(b=>b.toString("base64url")).join(".")};
const dec=(s:string)=>{const [i,t,d]=s.split(".");if(!i||!t||!d)throw Error("invalid secret");const cipher=createDecipheriv("aes-256-gcm",key(),Buffer.from(i,"base64url"));cipher.setAuthTag(Buffer.from(t,"base64url"));return Buffer.concat([cipher.update(Buffer.from(d,"base64url")),cipher.final()]).toString("utf8")};
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const b32=(b:Buffer)=>{let bits=0,v=0,out="";for(const byte of b){v=(v<<8)|byte;bits+=8;while(bits>=5){out+=alphabet[(v>>>(bits-5))&31];bits-=5}}if(bits)out+=alphabet[(v<<(5-bits))&31];return out};
const fromB32=(s:string)=>{let bits=0,v=0;const out:number[]=[];for(const c of s){const n=alphabet.indexOf(c);if(n<0)throw Error("invalid base32");v=(v<<5)|n;bits+=5;if(bits>=8){out.push((v>>>(bits-8))&255);bits-=8}}return Buffer.from(out)};
export function totp(secret:string,step=Math.floor(Date.now()/30000)){const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(step));const h=createHmac("sha1",fromB32(secret)).update(b).digest();const off=h[h.length-1]!&15;return ((h.readUInt32BE(off)&0x7fffffff)%1000000).toString().padStart(6,"0")};
const valid=(secret:string,code:string)=>/^\d{6}$/.test(code)&&[-1,0,1].some(d=>{const a=Buffer.from(totp(secret,Math.floor(Date.now()/30000)+d));return timingSafeEqual(a,Buffer.from(code))});
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const preauth=(id:string,ver:number,expires:number=Date.now()+5*60*1000)=>{const data=Buffer.from(JSON.stringify({id,ver,expires})).toString("base64url");return data+"."+createHmac("sha256",sessionSecret()).update("totp:"+data).digest("base64url")};
const pending=(token:string)=>{const [data,sig]=token.split(".");if(!data||!sig)throw httpError(401,"INVALID_2FA_CHALLENGE");const expected=createHmac("sha256",sessionSecret()).update("totp:"+data).digest("base64url");if(sig.length!==expected.length||!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))throw httpError(401,"INVALID_2FA_CHALLENGE");const p=JSON.parse(Buffer.from(data,"base64url").toString("utf8"));if(!p.id||!Number.isInteger(p.ver)||!Number.isFinite(p.expires)||p.expires<Date.now())throw httpError(401,"INVALID_2FA_CHALLENGE");return p as {id:string,ver:number,expires:number}};
export const issueTotpChallenge=preauth;
export const issueTotpChallengeAt=(id:string,ver:number,expires:number)=>preauth(id,ver,expires);
export const readPendingChallenge=pending;
// A stored secret that cannot be decrypted or decoded must reject the code, never throw a 500.
const codeFor=(secretEnc:string|null,code:string)=>{if(!secretEnc)return false;try{return valid(dec(secretEnc),code)}catch{return false}};
export const checkTotpCode=(secretEnc:string|null,code:string)=>codeFor(secretEnc,code);
const handler=(fn:(req:AuthedRequest,res:any)=>Promise<void>)=>async(req:AuthedRequest,res:any,next:any)=>{try{await fn(req,res)}catch(e){next(e)}};
// S1-046: the second factor re-checks the agency gate of the password step (own agency and parent DMC).
const getUser=async(req:AuthedRequest)=>{
  const p=pending(String(req.body?.challenge||""));
  const u=(await pool.query(
    `SELECT u.id,u.email,u.role,u.agency_id,u.active,u.token_version,u.totp_enabled,u.totp_secret_enc,u.totp_recovery_hashes,
            a.active AS agency_active,p.active AS parent_agency_active
       FROM users u LEFT JOIN agencies a ON a.id=u.agency_id
       LEFT JOIN agencies p ON p.id=a.parent_agency_id WHERE u.id=$1`,[p.id])).rows[0];
  if(!u||!u.active||u.token_version!==p.ver||!required(u.role))throw httpError(401,"INVALID_2FA_CHALLENGE");
  if(u.agency_id&&!(u.agency_active&&u.parent_agency_active!==false))throw httpError(401,"INVALID_2FA_CHALLENGE");
  return u;
};
const throttle=async(id:string)=>{const r=await pool.query("SELECT count(*)::int AS n FROM totp_attempts WHERE user_id=$1 AND NOT success AND attempted_at>now()-interval '15 minutes'",[id]);if(r.rows[0].n>=5)throw httpError(429,"TOO_MANY_2FA_ATTEMPTS")};
const record=async(id:string,success:boolean)=>pool.query("INSERT INTO totp_attempts(user_id,success) VALUES($1,$2)",[id,success]);
// When enforcement is OFF, an authenticated administrator can opt into enrolment.
totpRouter.post("/api/auth/2fa/challenge",authenticate,roles("system_admin","back_office","master_agency","sub_agency"),handler(async(req,res)=>{
 const u=(await pool.query("SELECT id,token_version,totp_enabled FROM users WHERE id=$1",[req.auth!.sub])).rows[0];
 if(!u)throw httpError(401,"INVALID_SESSION");
 res.json({challenge:issueTotpChallenge(u.id,u.token_version),enrolRequired:!u.totp_enabled});
}));
totpRouter.post("/api/auth/2fa/enrol",handler(async(req,res)=>{const u=await getUser(req);if(u.totp_enabled)throw httpError(409,"2FA_ALREADY_ENABLED");const secret=b32(randomBytes(20));await pool.query("UPDATE users SET totp_secret_enc=$2 WHERE id=$1 AND NOT totp_enabled",[u.id,enc(secret)]);await audit(pool,u.id,u.agency_id,"auth.2fa_enrol_started","user",u.id);res.json({secret,otpauthUri:`otpauth://totp/${encodeURIComponent("BED4BOOK:"+u.email)}?secret=${secret}&issuer=BED4BOOK&algorithm=SHA1&digits=6&period=30`})}));
totpRouter.post("/api/auth/2fa/verify",handler(async(req,res)=>{const u=await getUser(req);await throttle(u.id);const code=String(req.body?.code||"");const ok=codeFor(u.totp_secret_enc,code);await record(u.id,ok);if(!ok)throw httpError(401,"INVALID_2FA_CODE");const recovery=Array.from({length:8},()=>randomBytes(12).toString("hex"));if(!u.totp_enabled){await pool.query("UPDATE users SET totp_enabled=true,totp_recovery_hashes=$2::jsonb WHERE id=$1",[u.id,JSON.stringify(recovery.map(hash))]);await audit(pool,u.id,u.agency_id,"auth.2fa_enabled","user",u.id)}
 await audit(pool,u.id,u.agency_id,"auth.login","user",u.id);
 await issueTrustedDevice(pool,u,req,res);
 const token=issueSession({sub:u.id,role:u.role,agencyId:u.agency_id,ver:u.token_version},sessionSecret());
 setSessionCookie(req,res,issueSession({sub:u.id,role:u.role,agencyId:u.agency_id,ver:u.token_version,max:Math.floor(Date.now()/1000)+BROWSER_SESSION_MAX_SECONDS},sessionSecret()));
 res.json({token,tokenType:"Bearer",expiresIn:28800,...(!u.totp_enabled?{recoveryCodes:recovery}:{})});
}));
totpRouter.post("/api/auth/2fa/recover",handler(async(req,res)=>{
 const u=await getUser(req);await throttle(u.id);if(!u.totp_enabled)throw httpError(409,"2FA_NOT_ENABLED");
 const digest=hash(String(req.body?.recoveryCode||""));
 // Single-use is enforced by the UPDATE itself, not by a prior read: the code is removed only while it is
 // still present, so two concurrent requests carrying the same code cannot both be accepted.
 const consumed=(await pool.query(
  `UPDATE users u SET totp_recovery_hashes=COALESCE((
     SELECT jsonb_agg(x.val ORDER BY x.ord)
       FROM jsonb_array_elements_text(u.totp_recovery_hashes) WITH ORDINALITY AS x(val,ord)
      WHERE x.val <> $2),'[]'::jsonb)
    WHERE u.id=$1 AND u.totp_recovery_hashes @> to_jsonb($2::text)
    RETURNING u.id`,[u.id,digest])).rowCount===1;
 await record(u.id,consumed);
 if(!consumed)throw httpError(401,"INVALID_RECOVERY_CODE");
 await audit(pool,u.id,u.agency_id,"auth.2fa_recovery_used","user",u.id);await audit(pool,u.id,u.agency_id,"auth.login","user",u.id);
 await issueTrustedDevice(pool,u,req,res);
 const token=issueSession({sub:u.id,role:u.role,agencyId:u.agency_id,ver:u.token_version},sessionSecret());
 // Same browser session as /verify: the recovery path must leave the operator signed in, not just hand back a token.
 setSessionCookie(req,res,issueSession({sub:u.id,role:u.role,agencyId:u.agency_id,ver:u.token_version,max:Math.floor(Date.now()/1000)+BROWSER_SESSION_MAX_SECONDS},sessionSecret()));
 res.json({token,tokenType:"Bearer",expiresIn:28800})}));
totpRouter.post("/api/admin/users/:id/2fa/disable",authenticate,roles("system_admin"),handler(async(req,res)=>{const id=String(req.params.id||"");if(!/^[0-9a-f-]{36}$/i.test(id))throw httpError(404,"NOT_FOUND");await withTransaction(async db=>{const u=(await db.query("UPDATE users SET totp_enabled=false,totp_secret_enc=NULL,totp_recovery_hashes='[]'::jsonb,token_version=token_version+1 WHERE id=$1 AND role IN ('system_admin','back_office','master_agency','sub_agency') RETURNING id,agency_id",[id])).rows[0];if(!u)throw httpError(404,"NOT_FOUND");await revokeTrustedDevices(db,id);await audit(db,req.auth!.sub,req.auth!.agencyId,"auth.2fa_disabled","user",id,{targetAgencyId:u.agency_id})});res.json({ok:true,sessionsRevoked:true})}));
