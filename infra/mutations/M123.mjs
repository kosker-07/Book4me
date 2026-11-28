export default {
 "id": "M123",
 "what": "Channel audit lost: a conversation turn is recorded but no audit row names actor, channel and agent",
 "expect": [
  "S1-207b: both channels write audit entries with actor, channel and agent"
 ],
 "tests": [
  "tests/server/ma1-approval-guard.integration.test.ts"
 ],
 "edits": [
  [
   "server/ai/conversations.ts",
   "    \"INSERT INTO ai_audit(run_id, agent_id, tenant_id, action, detail) VALUES ($1,$2,$3,'conversation.turn',$4)\",",
   "    \"INSERT INTO ai_audit(run_id, agent_id, tenant_id, action, detail) VALUES ($1,$2,$3,'conversation.audit_skipped',$4)\","
  ]
 ]
}
