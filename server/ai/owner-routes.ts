import {Router} from "express";
import {pool} from "../db";
import {authenticate,type AuthedRequest} from "../http";
import {ownerCommandAttested} from "./atlas-policy";
import {runPlatformAgent} from "./agents/runner";
import type {ModelClient} from "./model";
export const ownerAssistantRouter=Router();
// Test seam: the real route uses the configured provider. Tests replace it to drive the tool loop without a network call.
let modelOverride: ModelClient | undefined;
export const setOwnerAssistantModel=(model: ModelClient | undefined): void=>{modelOverride=model};
ownerAssistantRouter.post("/api/ai/assistant/ask",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    if(req.auth?.role==="master_agency"||req.auth?.role==="sub_agency")
      return res.status(404).json({error:"NOT_FOUND"});
    if(req.auth?.role!=="system_admin")
      return res.status(403).json({error:"FORBIDDEN"});
    const question=req.body?.question;
    if(typeof question!=="string"||!question.trim()||question.length>4000)
      return res.status(400).json({error:"INVALID_QUESTION"});
    const result=await runPlatformAgent(pool,"owner-assistant",{trigger:"owner_question",prompt:question.trim()},{model:modelOverride});
    res.json({runId:result.runId,status:result.status,answer:result.text,...(result.error?{error:result.error}:{})});
  }catch(e){next(e)}
});
// S2 A3a: a direct command from the owner's own 2FA-verified session is its own approval. No other actor and no
// text from mail, documents or chat can take this path: the route requires system_admin and a TOTP-enabled user.
ownerAssistantRouter.post("/api/ai/assistant/command",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    if(req.auth?.role!=="system_admin")
      return res.status(403).json({error:"FORBIDDEN"});
    if(!(await ownerCommandAttested(pool,req.auth?.sub)))
      return res.status(403).json({error:"2FA_REQUIRED"});
    const command=req.body?.command;
    if(typeof command!=="string"||!command.trim()||command.length>4000)
      return res.status(400).json({error:"INVALID_COMMAND"});
    const result=await runPlatformAgent(pool,"owner-assistant",
      {trigger:"owner_command",prompt:command.trim(),ownerCommand:true},{model:modelOverride});
    res.json({runId:result.runId,status:result.status,answer:result.text,approvals:result.approvals,
      ...(result.error?{error:result.error}:{})});
  }catch(e){next(e)}
});
