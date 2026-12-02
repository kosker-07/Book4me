import {Router} from "express";
import {pool} from "../db";
import {authenticate,type AuthedRequest} from "../http";
import {ownerCommandAttested} from "./atlas-policy";
import {runPlatformAgent} from "./agents/runner";
import type {ModelClient} from "./model";
import {recordConversationTurn} from "./conversations";
export const ownerAssistantRouter=Router();
// Test seam: the real route uses the configured provider. Tests replace it to drive the tool loop without a network call.
let ownerCommandModel: ModelClient | null = null;
export function setOwnerCommandModel(model: ModelClient | null): void { ownerCommandModel = model; }
// Kept for the platform-agent test seam name.
export const setOwnerAssistantModel = setOwnerCommandModel;
const modelOptions = () => ownerCommandModel ? { model: ownerCommandModel } : {};
ownerAssistantRouter.post("/api/ai/assistant/ask",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    if(req.auth?.role==="master_agency"||req.auth?.role==="sub_agency")
      return res.status(404).json({error:"NOT_FOUND"});
    if(req.auth?.role!=="system_admin")
      return res.status(403).json({error:"FORBIDDEN"});
    const question=req.body?.question;
    if(typeof question!=="string"||!question.trim()||question.length>4000)
      return res.status(400).json({error:"INVALID_QUESTION"});
    const result=await runPlatformAgent(pool,"owner-assistant",{trigger:"owner_question",prompt:question.trim()},modelOptions());
    if(result.runId)
      await recordConversationTurn(pool,{agentId:"owner-assistant",tenantId:null,actor:req.auth.sub,
        channel:"chat",runId:result.runId,text:question.trim()});
    res.json({runId:result.runId,status:result.status,answer:result.text,...(result.error?{error:result.error}:{})});
  }catch(e){next(e)}
});
// S2 A3a: a direct command from the owner's own 2FA-verified session is its own approval. No other actor and no
// text from mail, documents or chat can take this path: the route requires system_admin and a TOTP-enabled user.
ownerAssistantRouter.post("/api/ai/assistant/command",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    if(req.auth?.role!=="system_admin")
      return res.status(403).json({error:"FORBIDDEN"});
    const command=req.body?.command;
    if(typeof command!=="string"||!command.trim()||command.length>4000)
      return res.status(400).json({error:"INVALID_COMMAND"});
    // A password-only session still records the command, but it waits for the owner's own tap (one-line summary).
    // Only a session whose token carries the second_factor claim applies it at once.
    const attested=await ownerCommandAttested(pool,req.auth?.sub,req.auth?.second_factor);
    const result=await runPlatformAgent(pool,"owner-assistant",
      {trigger:attested?"owner_command":"owner_question",prompt:command.trim(),ownerCommand:attested,commandText:command.trim(),holdForApproval:!attested},modelOptions());
    // The one-line impact summary written with each applied command. A pending row has none yet.
    const impact=result.approvals.length
      ? (await pool.query("SELECT summary FROM owner_notifications WHERE event_key = ANY($1::text[]) ORDER BY created_at LIMIT 1",
          [result.approvals.map((id:string)=>"atlas:owner:"+id)])).rows[0]?.summary??null
      : null;
    res.json({runId:result.runId,status:result.status,answer:result.text,approvals:result.approvals,
      ...(impact?{impact}:{}),...(result.error?{error:result.error}:{})});
  }catch(e){next(e)}
});
