import {Router} from "express";
import {pool,withTransaction} from "../db";
import {authenticate,type AuthedRequest} from "../http";
import {runPlatformAgent} from "./agents/runner";
import {runTenantAssistant,tenantAssistantGate} from "./agents/tenant";
import {recordConversationTurn} from "./conversations";
import {atlasGuestRoutes} from "./router";
import {consentPolicy,isApproved,makeRequest,decide} from "./chat-consent";
export const ownerAssistantRouter=Router();
const consentId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
ownerAssistantRouter.post("/api/ai/assistant/ask",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    const role=req.auth?.role;
    const question=req.body?.question;
    if(req.body?.consent!==undefined&&role!=="system_admin")return res.status(403).json({error:"FORBIDDEN"});
    if(role==="master_agency"||role==="sub_agency"){
      const tenantId=req.auth?.agencyId;
      if(!tenantId) return res.status(404).json({error:"NOT_FOUND"});
      const gate=await tenantAssistantGate(pool,tenantId,role,req.auth?.sub);
      if(gate==="locked") return res.status(404).json({error:"NOT_FOUND"});
      // The DMC AI module is off: the assistant does not exist for this tenant, exactly as before S1.20.
      if(gate!=="on") return res.status(404).json({error:"NOT_FOUND"});
      if(typeof question!=="string"||!question.trim()||question.length>4000)
        return res.status(400).json({error:"INVALID_QUESTION"});
      const result=await runTenantAssistant(pool,tenantId,{trigger:"assistant",prompt:question.trim()});
      return res.json({runId:result.runId,status:result.status,answer:result.text,...(result.error?{error:result.error}:{})});
    }
    if(req.auth?.role!=="system_admin")
      return res.status(403).json({error:"FORBIDDEN"});
    if(typeof question!=="string"||!question.trim()||question.length>4000)
      return res.status(400).json({error:"INVALID_QUESTION"});
    const actor=req.auth.sub, prompt=question.trim(), routes=await atlasGuestRoutes(pool);
    const policy=consentPolicy(routes);
    const choice=req.body?.consent;
    if(choice!==undefined){
      if(typeof choice?.id!=="string"||!consentId.test(choice.id)||typeof choice.approve!=="boolean")
        return res.status(400).json({error:"INVALID_ATLAS_CONSENT"});
      const accepted=await withTransaction(tx=>decide(tx,actor,policy,choice.id,prompt,choice.approve));
      if(!accepted) return res.json({status:"consent_already_handled",answer:""});
      if(!choice.approve) return res.json({status:"consent_cancelled",answer:""});
    }else if(routes.length && !(await isApproved(pool,actor,policy))){
      return res.json({status:"consent_required",answer:"",consentId:await makeRequest(pool,actor,policy,prompt)});
    }
    const result=await runPlatformAgent(pool,"owner-assistant",{trigger:"owner_question",prompt},{approvedGuestRoutes:routes});
    if(result.runId)
      await recordConversationTurn(pool,{agentId:"owner-assistant",tenantId:null,actor:req.auth.sub,
        channel:"chat",runId:result.runId,text:question.trim()});
    res.json({runId:result.runId,status:result.status,answer:result.text,...(result.error?{error:result.error}:{}),
      ...(result.guestProcessing?{guestProcessing:result.guestProcessing}:{})});
  }catch(e){next(e)}
});
