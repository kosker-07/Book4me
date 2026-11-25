import {Router} from "express";
import {pool} from "../db";
import {authenticate,type AuthedRequest} from "../http";
import {runPlatformAgent} from "./agents/runner";
import {pgRunStore} from "./store";

// S1-191: the panel opens on every DMC screen and sends the open record's context. Only known screen
// roots are accepted, so a typo or an injected name never reaches a record lookup.
const PANEL_SCREEN_ROOTS=new Set(["dashboard","bookings","hotels","contracts","rates","finance",
  "subagencies","management","reports","crm","operations","transfers","tours","flights","hr","agent","settings"]);
function panelScreen(value:unknown):string|null{
  if(typeof value!=="string")return null;
  const screen=value.trim();
  if(!screen||screen.length>120)return null;
  const root=screen.split(".")[0];
  if(!root)return null;
  return PANEL_SCREEN_ROOTS.has(root)?screen:null;
}
// S1-192: a record is visible only inside the row's owning agency. Unknown record types fail closed.
const RECORD_SCOPE:Record<string,{table:string;column:string}>={bookings:{table:"bookings",column:"agency_id"},hotels:{table:"hotels",column:"owner_agency_id"}};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function visibleRecord(agencyId:string,screen:string,recordId:unknown):Promise<string|null>{
  if(typeof recordId!=="string"||!UUID.test(recordId))return null;
  const root=screen.split(".")[0];
  if(!root)return null;
  const scope=RECORD_SCOPE[root];
  if(!scope)return null;
  const row=(await pool.query(`SELECT id FROM ${scope.table} WHERE id=$1 AND ${scope.column}=$2`,[recordId,agencyId])).rows[0];
  return row?.id??null;
}

const CHANGE_STATUS=["approved","rejected","cancelled"];
async function tenantAsk(req:AuthedRequest,res:any,next:any){
  try{
    const agencyId=req.auth!.agencyId;
    if(!agencyId)return res.status(403).json({error:"AGENCY_CONTEXT_REQUIRED"});
    const question=req.body?.question;
    if(typeof question!=="string"||!question.trim()||question.length>4000)
      return res.status(400).json({error:"INVALID_QUESTION"});
    const screen=panelScreen(req.body?.screen);
    if(!screen)return res.status(400).json({error:"INVALID_CONTEXT"});
    const recordId=req.body?.recordId;
    const wantsRecord=recordId!==undefined||screen.endsWith(".detail");
    if(wantsRecord&&recordId===undefined)return res.status(400).json({error:"INVALID_CONTEXT"});
    const id:string|null=wantsRecord?await visibleRecord(agencyId,screen,recordId):null;
    if(wantsRecord&&!id)return res.status(404).json({error:"NOT_FOUND"});
    const change=req.body?.recordChange;
    if(change===undefined)return res.json({runId:null,status:"disabled",answer:"",screen,recordId:id});
    if(!id)return res.status(400).json({error:"INVALID_CONTEXT"});
    if(typeof change!=="object"||change===null||typeof change.status!=="string"||!CHANGE_STATUS.includes(change.status))
      return res.status(400).json({error:"INVALID_CHANGE"});
    const reason=typeof change.reason==="string"&&change.reason.trim()?change.reason.trim().slice(0,500):"Requested from the AI panel";
    // S1-193: the panel never applies a record change. It queues one approval and returns its id.
    const approvalId=await pgRunStore(pool).enqueueApproval({runId:null,agentId:"owner-assistant",tenantId:agencyId,
      action:"changeBookingStatus",payload:{bookingId:id,status:change.status,reason},risk:"high",
      summary:`Change booking ${id} status to ${change.status}`});
    res.json({runId:null,status:"approval_required",applied:false,approvalId,screen,recordId:id,answer:""});
  }catch(e){next(e)}
}

export const ownerAssistantRouter=Router();
ownerAssistantRouter.post("/api/ai/assistant/ask",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    if(req.auth?.role==="master_agency"||req.auth?.role==="sub_agency")return tenantAsk(req,res,next);
    if(req.auth?.role!=="system_admin")
      return res.status(403).json({error:"FORBIDDEN"});
    const question=req.body?.question;
    if(typeof question!=="string"||!question.trim()||question.length>4000)
      return res.status(400).json({error:"INVALID_QUESTION"});
    const result=await runPlatformAgent(pool,"owner-assistant",{trigger:"owner_question",prompt:question.trim()});
    res.json({runId:result.runId,status:result.status,answer:result.text,...(result.error?{error:result.error}:{})});
  }catch(e){next(e)}
});
