import {Router} from "express";
import {pool} from "../db";
import {authenticate,type AuthedRequest} from "../http";
import {runPlatformAgent} from "./agents/runner";
import {recordConversationTurn} from "./conversations";
export const ownerAssistantRouter=Router();
ownerAssistantRouter.post("/api/ai/assistant/ask",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    // Allow system_admin, master_agency, and sub_agency - the tool handles authorization
    const allowedRoles = ["system_admin", "master_agency", "sub_agency"];
    if(!req.auth || !allowedRoles.includes(req.auth.role))
      return res.status(403).json({error:"FORBIDDEN"});
    const question=req.body?.question;
    if(typeof question!=="string"||!question.trim()||question.length>4000)
      return res.status(400).json({error:"INVALID_QUESTION"});
    const result=await runPlatformAgent(pool,"owner-assistant",{trigger:"owner_question",prompt:question.trim(),actor:{sub:req.auth.sub,role:req.auth.role,agencyId:req.auth.agencyId??null}});
    if(result.runId)
      await recordConversationTurn(pool,{agentId:"owner-assistant",tenantId:null,actor:req.auth.sub,
        channel:"chat",runId:result.runId,text:question.trim()});
    res.json({runId:result.runId,status:result.status,answer:result.text,...(result.files?{files:result.files}:{}),...(result.error?{error:result.error}:{})});
  }catch(e){next(e)}
});
