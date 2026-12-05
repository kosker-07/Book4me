import {createHash,randomUUID} from "node:crypto";
import type {Db} from "./store";
const hash=(x:string)=>createHash("sha256").update(x).digest("hex");
export const consentPolicy=(routes:readonly string[])=>hash(JSON.stringify(["atlas-guest-chat-v1",[...routes].sort()]));
const bound=(id:string,question:string)=>hash(JSON.stringify([id,question]));
export async function isApproved(db:Db,actor:string,policy:string){
  return (await db.query("SELECT 1 FROM ai_atlas_chat_consents WHERE actor_id=$1 AND policy_fingerprint=$2",[actor,policy])).rows.length>0;
}
export async function makeRequest(db:Db,actor:string,policy:string,question:string){
  const id=randomUUID();
  await db.query("DELETE FROM ai_atlas_chat_consent_requests WHERE actor_id=$1 AND expires_at<=now()",[actor]);
  await db.query("INSERT INTO ai_atlas_chat_consent_requests(id,actor_id,policy_fingerprint,question_fingerprint,expires_at) VALUES($1,$2,$3,$4,now()+interval '10 minutes')",[id,actor,policy,bound(id,question)]);
  return id;
}
// Must run in a transaction. The guarded update claims each request at most once across processes.
export async function decide(tx:Db,actor:string,policy:string,id:string,question:string,approve:boolean){
  const decision=approve?"approved":"cancelled";
  const result=await tx.query("UPDATE ai_atlas_chat_consent_requests SET decision=$5 WHERE id=$1 AND actor_id=$2 AND policy_fingerprint=$3 AND question_fingerprint=$4 AND expires_at>now() AND decision IS NULL RETURNING id",[id,actor,policy,bound(id,question),decision]);
  if(!result.rows.length)return false;
  if(approve)await tx.query("INSERT INTO ai_atlas_chat_consents(actor_id,policy_fingerprint) VALUES($1,$2) ON CONFLICT DO NOTHING",[actor,policy]);
  await tx.query("INSERT INTO ai_audit(run_id,agent_id,tenant_id,action,detail) VALUES(NULL,'owner-assistant',NULL,$1,$2)",["atlas.chat_consent."+decision,{actorId:actor,requestId:id,policy}]);
  return true;
}
