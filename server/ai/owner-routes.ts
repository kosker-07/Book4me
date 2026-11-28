import {Router} from "express";
import {pool} from "../db";
import {authenticate,type AuthedRequest} from "../http";
import {runPlatformAgent} from "./agents/runner";
import {recordConversationTurn,listConversations,getConversation,appendConversationMessage} from "./conversations";
export const ownerAssistantRouter=Router();
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Isolation (#513, S1-176): every lookup is keyed by the caller and the caller's tenant scope.
// A row owned by someone else, or by another DMC, is NOT_FOUND - never FORBIDDEN.
const scopeOf=(req:AuthedRequest)=>({actor:req.auth!.sub,tenantId:req.auth!.agencyId??null});
ownerAssistantRouter.get("/api/ai/assistant/conversations",authenticate,async(req:AuthedRequest,res,next)=>{
  try{res.json({items:await listConversations(pool,scopeOf(req))})}catch(e){next(e)}
});
ownerAssistantRouter.get("/api/ai/assistant/conversations/:id",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    const id=String(req.params.id??"");
    if(!UUID.test(id))return res.status(404).json({error:"NOT_FOUND"});
    const conversation=await getConversation(pool,id,scopeOf(req));
    if(!conversation)return res.status(404).json({error:"NOT_FOUND"});
    res.json(conversation);
  }catch(e){next(e)}
});
ownerAssistantRouter.post("/api/ai/assistant/conversations/:id/messages",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    const id=String(req.params.id??"");
    if(!UUID.test(id))return res.status(404).json({error:"NOT_FOUND"});
    const text=req.body?.text;
    if(typeof text!=="string"||!text.trim()||text.length>8000)
      return res.status(400).json({error:"INVALID_MESSAGE"});
    const appended=await appendConversationMessage(pool,id,scopeOf(req),{channel:"chat",text:text.trim()});
    if(!appended)return res.status(404).json({error:"NOT_FOUND"});
    res.json({ok:true,id});
  }catch(e){next(e)}
});
ownerAssistantRouter.post("/api/ai/assistant/ask",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    if(req.auth?.role==="master_agency"||req.auth?.role==="sub_agency")
      return res.status(404).json({error:"NOT_FOUND"});
    if(req.auth?.role!=="system_admin")
      return res.status(403).json({error:"FORBIDDEN"});
    const question=req.body?.question;
    if(typeof question!=="string"||!question.trim()||question.length>4000)
      return res.status(400).json({error:"INVALID_QUESTION"});
    const result=await runPlatformAgent(pool,"owner-assistant",{trigger:"owner_question",prompt:question.trim()});
    if(result.runId)
      await recordConversationTurn(pool,{agentId:"owner-assistant",tenantId:null,actor:req.auth.sub,
        channel:"chat",runId:result.runId,text:question.trim()});
    res.json({runId:result.runId,status:result.status,answer:result.text,...(result.error?{error:result.error}:{})});
  }catch(e){next(e)}
});
