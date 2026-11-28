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

export interface ConversationScope {
  actor: string;
  tenantId: string | null;
}

export interface ConversationSummary {
  id: string;
  agentId: string;
  tenantId: string | null;
  lastSeenAt: string;
}

export interface ConversationMessage {
  channel: ConversationChannel;
  role: string;
  body: string;
  createdAt: string;
}

/** Only rows owned by the caller inside the caller's tenant scope. A mismatch is a 404 upstream. */
export async function listConversations(db: Db, scope: ConversationScope): Promise<ConversationSummary[]> {
  const { rows } = await db.query(
    `SELECT id, agent_id, tenant_id, last_seen_at FROM ai_conversations
      WHERE actor = $1 AND tenant_id IS NOT DISTINCT FROM $2::uuid
      ORDER BY last_seen_at DESC, created_at DESC`,
    [scope.actor, scope.tenantId]);
  return rows.map((r: any) => ({ id: r.id, agentId: r.agent_id, tenantId: r.tenant_id, lastSeenAt: r.last_seen_at }));
}

export async function getConversation(db: Db, id: string, scope: ConversationScope):
  Promise<(ConversationSummary & { messages: ConversationMessage[] }) | null> {
  const { rows } = await db.query(
    `SELECT id, agent_id, tenant_id, last_seen_at FROM ai_conversations
      WHERE id = $1 AND actor = $2 AND tenant_id IS NOT DISTINCT FROM $3::uuid`,
    [id, scope.actor, scope.tenantId]);
  if (!rows[0]) return null;
  const messages = await db.query(
    `SELECT channel, role, body, created_at FROM ai_conversation_messages
      WHERE conversation_id = $1 ORDER BY created_at, id`, [id]);
  return {
    id: rows[0].id, agentId: rows[0].agent_id, tenantId: rows[0].tenant_id, lastSeenAt: rows[0].last_seen_at,
    messages: messages.rows.map((m: any) =>
      ({ channel: m.channel, role: m.role, body: m.body, createdAt: m.created_at })),
  };
}

/** Appends a user turn only when the conversation is visible to the caller. Returns false on mismatch. */
export async function appendConversationMessage(db: Db, id: string, scope: ConversationScope,
  message: { channel: ConversationChannel; text: string; runId?: string | null }): Promise<boolean> {
  if (!(await getConversation(db, id, scope))) return false;
  await db.query(
    "INSERT INTO ai_conversation_messages(conversation_id, channel, role, body, run_id) VALUES ($1,$2,'user',$3,$4)",
    [id, message.channel, message.text.slice(0, 8000), message.runId ?? null]);
  await db.query("UPDATE ai_conversations SET last_seen_at = now() WHERE id = $1", [id]);
  return true;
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
