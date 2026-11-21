// Human feedback log. Every approve/reject/edit is recorded so the agent can learn the owner's taste from
// the last few same-kind decisions. Stored in ai_feedback; never sent anywhere.
import type { Db } from "./store";

export type FeedbackDecision = "approve" | "reject" | "edit";
export interface FeedbackInput {
  agentId: string;
  action: string;
  decision: FeedbackDecision;
  approvalId?: string | null;
  before?: unknown;
  after?: unknown;
  note?: string | null;
  decidedBy: string;
}
export interface FeedbackRow { decision: FeedbackDecision; before: unknown; after: unknown; note: string | null }

export const DEFAULT_FEEDBACK_LIMIT = 5;
export const DEFAULT_FEEDBACK_MAX_CHARS = 800;

export async function recordFeedback(db: Db, input: FeedbackInput): Promise<void> {
  await db.query(
    `INSERT INTO ai_feedback(agent_id, action, decision, approval_id, before, after, note, decided_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [input.agentId, input.action, input.decision, input.approvalId ?? null,
      input.before === undefined ? null : JSON.stringify(input.before),
      input.after === undefined ? null : JSON.stringify(input.after),
      input.note ?? null, input.decidedBy],
  );
}

export async function recentFeedback(
  db: Db,
  options: { agentId: string; decision: FeedbackDecision; limit?: number },
): Promise<FeedbackRow[]> {
  const limit = Math.max(1, Math.min(20, options.limit ?? DEFAULT_FEEDBACK_LIMIT));
  return (await db.query(
    `SELECT decision, before, after, note FROM ai_feedback
     WHERE agent_id = $1 AND decision = $2 ORDER BY created_at DESC LIMIT $3`,
    [options.agentId, options.decision, limit],
  )).rows as FeedbackRow[];
}

const show = (value: unknown): string => {
  if (value === null || value === undefined) return "—";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
};

const PAST: Record<FeedbackDecision, string> = { approve: "approved", reject: "rejected", edit: "edited" };

export function feedbackBlock(rows: FeedbackRow[], maxChars: number = DEFAULT_FEEDBACK_MAX_CHARS): string {
  if (!rows.length) return "";
  const header = "PAST HUMAN DECISIONS FOR THIS ACTION — follow the same taste:";
  let out = header;
  for (const row of rows) {
    const line = `- ${PAST[row.decision] ?? row.decision}: ${show(row.before)} → ${show(row.after)}${row.note ? ` (${row.note})` : ""}`;
    if (out.length + line.length + 1 > maxChars) break;
    out += `\n${line}`;
  }
  return out;
}
