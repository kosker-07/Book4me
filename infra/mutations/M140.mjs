// M140: S1-175. The assistant audit must name the acting user; dropping it makes S1-175a red.
export default {
 "id": "M140",
 "what": "Assistant audit drops the acting user: ai_audit.actor_user_id is written as null",
 "expect": [
  "S1-175a"
 ],
 "tests": [
  "tests/server/ai4-assistant-audit-cost.integration.test.ts"
 ],
 "edits": [
  [
   "server/ai/store.ts",
   "[e.runId, e.agentId, e.tenantId, e.actorUserId ?? null, e.action, JSON.stringify(e.detail)]",
   "[e.runId, e.agentId, e.tenantId, null, e.action, JSON.stringify(e.detail)]"
  ]
 ]
};
