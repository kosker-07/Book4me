import {Router} from "express";
import {pool} from "../db";
import {authenticate,type AuthedRequest} from "../http";
import {runPlatformAgent} from "./agents/runner";
import {runTenantAssistant,tenantAssistantGate} from "./agents/tenant";
import {recordConversationTurn} from "./conversations";
export function createOwnerAssistantRouter(runOwner: typeof runPlatformAgent = runPlatformAgent) {
const router=Router();
router.post("/api/ai/assistant/ask",authenticate,async(req:AuthedRequest,res,next)=>{
  try{
    const role=req.auth?.role;
    const question=req.body?.question;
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
      return res.json({runId:result.runId,status:result.status,answer:result.text,...(result.files?{files:result.files}:{}),...(result.error?{error:result.error}:{})});
    }
    if(req.auth?.role!=="system_admin")
      return res.status(403).json({error:"FORBIDDEN"});
    if(typeof question!=="string"||!question.trim()||question.length>4000)
      return res.status(400).json({error:"INVALID_QUESTION"});
    const result=await runOwner(pool,"owner-assistant",{trigger:"owner_question",prompt:question.trim(),actor:{sub:req.auth.sub,role:req.auth.role,agencyId:req.auth.agencyId??null}});
    if(result.runId)
      await recordConversationTurn(pool,{agentId:"owner-assistant",tenantId:null,actor:req.auth.sub,
        channel:"chat",runId:result.runId,text:question.trim()});
    res.json({runId:result.runId,status:result.status,answer:result.text,...(result.files?{files:result.files}:{}),...(result.error?{error:result.error}:{})});
  }catch(e){next(e)}
});
return router;
}
export const ownerAssistantRouter=createOwnerAssistantRouter();
