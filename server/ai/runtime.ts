// Agent runtime. Our own layer owns the rules: daily token budget, tenant scope, audit of every step, and the
// approval gate. Low-risk tools run directly; medium/high-risk tools are never executed by the agent, they are
// queued for a human and the agent is told so. The model loop itself sits behind ModelClient.
import type { Block, Message, ModelClient, ToolSpec } from "./model";

export type Risk = "low" | "medium" | "high";
export interface ToolContext { tenantId: string | null; runId: string; agentId: string }
export interface AgentTool extends ToolSpec { risk: Risk; validate?: (input: any) => void; summarize?: (input: any) => string; amountEur?: (input: any) => number | undefined; ownerOnly?: (input: any) => boolean | Promise<boolean>; run: (input: any, ctx: ToolContext) => Promise<string> }
export interface Agent { id: string; model: string; system: string; enabled: boolean; dailyTokenBudget: number; tools: AgentTool[] }
export interface RunStore {
  tokensUsedToday(agentId: string): Promise<number>;
  startRun(agentId: string, tenantId: string | null, trigger: string): Promise<string>;
  // The model and provider are the ones this call actually used: the price depends on them, not on a global default.
  // callNo is the logical call of the run (1-based). A retry of that call must pass the same callNo so the meter
  // claims it once and never bills the provider twice; a fallback attempt is its own call and gets its own number.
  addUsage(runId: string, input: number, output: number, model: string | undefined, callNo: number, provider?: string): Promise<void>;
  finishRun(runId: string, status: RunStatus, error?: string): Promise<void>;
  audit(entry: { runId: string; agentId: string; tenantId: string | null; action: string; detail: Record<string, unknown> }): Promise<void>;
  enqueueApproval(a: { runId: string; agentId: string; tenantId: string | null; action: string; payload: unknown; summary: string; risk: "medium" | "high"; amountEur?: number; ownerOnly?: boolean }): Promise<string>;
}
export type RunStatus = "done" | "failed" | "budget_exceeded" | "step_limit" | "platform_budget_exceeded" | "quota_exceeded";
export interface RunResult { runId: string | null; status: RunStatus | "disabled"; text: string; approvals: string[]; /** Real failure reason (never silent): AI_NOT_CONFIGURED, AI_PROVIDER_<status>, ... */ error?: string }

/**
 * A run's share of the monthly package quota for one model call (#1198 A2). It is taken before the
 * provider call and released when that call is metered, or when the run ends without a reply. granted
 * false means the month has no room for one more call.
 */
export interface QuotaHold { granted: boolean; reservationId: string | null }
export interface QuotaReservations {
  reserve(tenantId: string | null, runId: string, callNo: number): Promise<QuotaHold>;
  release(runId: string): Promise<void>;
}

export const MAX_STEPS = 8;

/**
 * `quota` is the per-DMC AI package gate (S2 A1, #1198). It is asked before the first model call and after
 * every call; a spent quota ends the run with quota_exceeded and no further provider call. Booking, voucher
 * and document code never enters this function, so a stopped AI never blocks them.
 * `quotaReservations` (S2 A2, #1198) takes each call's share of the month before the provider call, so two
 * runs that read the same remaining allowance cannot both spend it; the hold is settled or released by end.
 */
export async function runAgent(deps: { store: RunStore; model: ModelClient; quota?: (tenantId: string | null) => Promise<boolean>; quotaReservations?: QuotaReservations }, agent: Agent, input: { tenantId: string | null; trigger: string; prompt: string }): Promise<RunResult> {
  if (!agent.enabled) return { runId: null, status: "disabled", text: "", approvals: [] };
  const { store, model, quota, quotaReservations } = deps;
  let used = await store.tokensUsedToday(agent.id);
  if (quota && await quota(input.tenantId)) {
    const stopId = await store.startRun(agent.id, input.tenantId, input.trigger);
    await store.finishRun(stopId, "quota_exceeded", "AI_QUOTA_EXCEEDED");
    return { runId: stopId, status: "quota_exceeded", text: "", approvals: [], error: "AI_QUOTA_EXCEEDED" };
  }
  const runId = await store.startRun(agent.id, input.tenantId, input.trigger);
  const ctx: ToolContext = { tenantId: input.tenantId, runId, agentId: agent.id };
  const log = (action: string, detail: Record<string, unknown>) => store.audit({ runId, agentId: agent.id, tenantId: input.tenantId, action, detail });
  const approvals: string[] = [];
  const end = async (status: RunStatus, text: string, error?: string): Promise<RunResult> => { await store.finishRun(runId, status, error); await log("run." + status, error ? { error } : {}); if (quotaReservations) await quotaReservations.release(runId).catch(() => {}); return { runId, status, text, approvals, ...(error ? { error } : {}) }; };
  if (used >= agent.dailyTokenBudget) return end("budget_exceeded", "");

  const specs: ToolSpec[] = agent.tools.map(t => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
  const messages: Message[] = [{ role: "user", content: input.prompt }];
  let text = "";
  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      // Take this call's share of the month before the provider call. Parallel runs contend for the same
      // allowance, so the reservation, not a read that they all share, decides who may call.
      if (quotaReservations) {
        const hold = await quotaReservations.reserve(input.tenantId, runId, step + 1);
        if (!hold.granted) return end("quota_exceeded", text, "AI_QUOTA_EXCEEDED");
      }
      const reply = await model.complete({ model: agent.model, system: agent.system, messages, tools: specs, maxTokens: 2000 });
      await store.addUsage(runId, reply.inputTokens, reply.outputTokens, reply.model ?? agent.model, reply.callNo ?? step + 1, reply.provider);
      // Re-read today's total (it includes other runs of this agent) and stop before any tool runs once it is spent.
      used = await store.tokensUsedToday(agent.id);
      text = reply.content.filter((b): b is Extract<Block, { type: "text" }> => b.type === "text").map(b => b.text).join("\n");
      // The spend this call accrued can exhaust the budget; stop before reporting a clean finish.
      if (used >= agent.dailyTokenBudget) return end("budget_exceeded", text);
      // A call may be the one that fills the package quota: stop before the next provider call.
      if (quota && await quota(input.tenantId)) return end("quota_exceeded", text, "AI_QUOTA_EXCEEDED");
      const calls = reply.content.filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use");
      if (!calls.length) return end("done", text);
      messages.push({ role: "assistant", content: reply.content });
      const results: Block[] = [];
      for (const call of calls) {
        const tool = agent.tools.find(t => t.name === call.name);
        if (!tool) { await log("tool.unknown", { name: call.name }); results.push({ type: "tool_result", tool_use_id: call.id, content: "UNKNOWN_TOOL", is_error: true }); continue; }
        try { tool.validate?.(call.input); } catch (e) {
          await log("tool.failed", { name: tool.name, error: String((e as Error).message).slice(0, 300) });
          results.push({ type: "tool_result", tool_use_id: call.id, content: "TOOL_FAILED", is_error: true });
          continue;
        }
        if (tool.risk !== "low") {
          const amountEur = tool.amountEur?.(call.input);
          // A loss-making action (money out) may only be approved by the owner, never by the back office.
          const ownerOnly = (await tool.ownerOnly?.(call.input)) === true;
          const id = await store.enqueueApproval({ runId, agentId: agent.id, tenantId: input.tenantId, action: tool.name, payload: call.input, summary: tool.summarize?.(call.input) ?? tool.name, risk: tool.risk, ownerOnly, ...(amountEur === undefined ? {} : { amountEur }) });
          approvals.push(id);
          await log("tool.queued_for_approval", { name: tool.name, approvalId: id, risk: tool.risk, ownerOnly });
          results.push({ type: "tool_result", tool_use_id: call.id, content: "QUEUED_FOR_HUMAN_APPROVAL: not executed. Do not retry; report that it awaits approval." });
          continue;
        }
        try {
          const out = await tool.run(call.input, ctx);
          await log("tool.ran", { name: tool.name });
          results.push({ type: "tool_result", tool_use_id: call.id, content: out.slice(0, 8000) });
        } catch (e) {
          await log("tool.failed", { name: tool.name, error: String((e as Error).message).slice(0, 300) });
          results.push({ type: "tool_result", tool_use_id: call.id, content: "TOOL_FAILED", is_error: true });
        }
      }
      messages.push({ role: "user", content: results });
      if (used >= agent.dailyTokenBudget) return end("budget_exceeded", text);
    }
    return end("step_limit", text);
  } catch (e) {
    return end("failed", text, String((e as Error).message).slice(0, 300));
  }
}
