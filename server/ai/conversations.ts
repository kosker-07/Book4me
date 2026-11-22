// MA1 (#480) S1-207: every channel feeds one conversation record and one audit trail.
import type { Db } from "./store";

export type ConversationChannel = "chat" | "email";
export interface ConversationTurn {
  agentId: string;
  tenantId: string | null;
  actor: string;
  channel: ConversationChannel;
  runId?: string | null;
  text: string;
  role?: "user" | "assistant";
}

/** Returns the conversation id. The same human+agent keeps one record whichever channel spoke. */
export async function recordConversationTurn(db: Db, turn: ConversationTurn): Promise<string> {
  const scope = turn.tenantId ?? "00000000-0000-0000-0000-000000000000";
  const insert = await db.query(
    `INSERT INTO ai_conversations(agent_id, tenant_id, actor) VALUES ($1,$2,$3)
     ON CONFLICT (agent_id, COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), actor) DO NOTHING
     RETURNING id`,
    [turn.agentId, turn.tenantId, turn.actor]);
  const id = insert.rows[0]?.id ?? (await db.query(
    `SELECT id FROM ai_conversations
      WHERE agent_id = $1 AND COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid) = $2 AND actor = $3`,
    [turn.agentId, scope, turn.actor])).rows[0]?.id;
  if (!id) throw new Error("CONVERSATION_NOT_FOUND");
  await db.query("UPDATE ai_conversations SET last_seen_at = now() WHERE id = $1", [id]);
  await db.query(
    "INSERT INTO ai_conversation_messages(conversation_id, channel, role, body, run_id) VALUES ($1,$2,$3,$4,$5)",
    [id, turn.channel, turn.role ?? "user", turn.text.slice(0, 8000), turn.runId ?? null]);
  await db.query(
    "INSERT INTO ai_audit(run_id, agent_id, tenant_id, action, detail) VALUES ($1,$2,$3,'conversation.turn',$4)",
    [turn.runId ?? null, turn.agentId, turn.tenantId,
      JSON.stringify({ actor: turn.actor, channel: turn.channel, agent: turn.agentId, conversationId: id })]);
  return id;
}
