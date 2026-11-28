// S1-129 — a verified second factor exempts this browser from the step for 72 h.
// The cookie carries an HMAC-signed payload; the database stores only a SHA-256 hash of the nonce,
// and the payload carries the user's token_version so every session-revoking event also revokes it.
import {createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import type {Request,Response} from "express";
import {sessionSecret} from "./http";

export const TRUSTED_DEVICE_COOKIE="b4b_2fa_device";
export const TRUSTED_DEVICE_TTL_SECONDS=72*60*60;

const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const isHttps=(req:Request)=>req.secure||String(req.headers["x-forwarded-proto"]||"").split(",")[0]!.trim().toLowerCase()==="https";
const attributes=(req:Request)=>`Path=/; HttpOnly; SameSite=Strict${isHttps(req)?"; Secure":""}`;
const sign=(payload:string)=>createHmac("sha256",sessionSecret()).update("device:"+payload).digest("base64url");

export const issueTrustedDevice=async(pool:{query:(...a:any[])=>Promise<any>},user:{id:string,token_version:number},req:Request,res:Response)=>{
  const nonce=randomBytes(32).toString("base64url");
  const payload=Buffer.from(JSON.stringify({u:user.id,v:user.token_version,n:nonce})).toString("base64url");
  await pool.query("DELETE FROM trusted_devices WHERE user_id=$1 AND expires_at<now()",[user.id]);
  await pool.query("INSERT INTO trusted_devices(user_id,device_hash,expires_at) VALUES($1,$2,now()+make_interval(secs=>$3))",[user.id,hash(nonce),TRUSTED_DEVICE_TTL_SECONDS]);
  res.append("Set-Cookie",`${TRUSTED_DEVICE_COOKIE}=${payload}.${sign(payload)}; Max-Age=${TRUSTED_DEVICE_TTL_SECONDS}; ${attributes(req)}`);
};

const readCookie=(req:Request)=>{
  for(const part of String(req.headers.cookie||"").split(";")){
    const eq=part.indexOf("=");
    if(eq>0&&part.slice(0,eq).trim()===TRUSTED_DEVICE_COOKIE)return part.slice(eq+1).trim()||null;
  }
  return null;
};

export const hasTrustedDevice=async(pool:{query:(...a:any[])=>Promise<any>},req:Request,user:{id:string,token_version:number})=>{
  const raw=readCookie(req);
  if(!raw)return false;
  const [payload,sig]=raw.split(".");
  if(!payload||!sig)return false;
  const expected=Buffer.from(sign(payload),"utf8");
  const given=Buffer.from(sig,"utf8");
  if(given.length!==expected.length||!timingSafeEqual(given,expected))return false;
  let parsed:{u?:string,v?:number,n?:string};
  try{parsed=JSON.parse(Buffer.from(payload,"base64url").toString("utf8"))}catch{return false}
  if(parsed.u!==user.id||parsed.v!==user.token_version||typeof parsed.n!=="string")return false;
  const row=await pool.query("SELECT 1 FROM trusted_devices WHERE user_id=$1 AND device_hash=$2 AND expires_at>now()",[user.id,hash(parsed.n)]);
  return row.rowCount===1;
};

export const revokeTrustedDevices=async(pool:{query:(...a:any[])=>Promise<any>},userId:string)=>{
  await pool.query("DELETE FROM trusted_devices WHERE user_id=$1",[userId]);
};

/** S1-129k: a suspended agency revokes the devices of its own users and of its sub-agencies' users. */
export const revokeAgencyTrustedDevices=async(pool:{query:(...a:any[])=>Promise<any>},agencyId:string)=>{
  await pool.query(
    `DELETE FROM trusted_devices WHERE user_id IN (
       SELECT id FROM users WHERE agency_id=$1
          OR agency_id IN (SELECT id FROM agencies WHERE parent_agency_id=$1))`,
    [agencyId]);
};
