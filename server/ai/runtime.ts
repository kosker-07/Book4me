// Agent runtime. Our own layer owns the rules: daily token budget, tenant scope, audit of every step, and the
// approval gate. Low-risk tools run directly; medium/high-risk tools are never executed by the agent, they are
// queued for a human and the agent is told so. The model loop itself sits behind ModelClient.
import type { Block, Message, ModelClient, ToolSpec } from "./model";
import { NoProviderError } from "./router";

export type Risk = "low" | "medium" | "high";
export interface ToolContext { tenantId: string | null; runId: string; agentId: string; actor?: { sub: string; role: string; agencyId: string | null } }
export interface AgentTool extends ToolSpec { risk: Risk; validate?: (input: any) => void; summarize?: (input: any) => string; amountEur?: (input: any) => number | undefined; ownerOnly?: (input: any) => boolean | Promise<boolean>; run: (input: any, ctx: ToolContext) => Promise<string> }
export interface Agent { id: string; model: string; system: string; enabled: boolean; dailyTokenBudget: number; tools: AgentTool[] }
export interface ExportCard { report: string; name: string; format: string; rowCount: number; empty: boolean; filters: Record<string, string>; createdAt: string; expiresAt: string; downloadUrl: string }
export interface RunStore {
  tokensUsedToday(agentId: string): Promise<number>;
  startRun(agentId: string, tenantId: string | null, trigger: string): Promise<string>;
  // The model and provider are the ones this call actually used: the price depends on them, not on a global default.
  addUsage(runId: string, input: number, output: number, model?: string, provider?: string): Promise<void>;
  finishRun(runId: string, status: RunStatus, error?: string): Promise<void>;
  audit(entry: { runId: string; agentId: string; tenantId: string | null; action: string; detail: Record<string, unknown> }): Promise<void>;
  enqueueApproval(a: { runId: string; agentId: string; tenantId: string | null; action: string; payload: unknown; summary: string; risk: "medium" | "high"; amountEur?: number; ownerOnly?: boolean }): Promise<string>;
}
export type RunStatus = "done" | "failed" | "budget_exceeded" | "step_limit" | "platform_budget_exceeded" | "queued_no_provider";
export interface RunResult { runId: string | null; status: RunStatus | "disabled"; text: string; approvals: string[]; /** Real failure reason (never silent): AI_NOT_CONFIGURED, AI_PROVIDER_<status>, ... */ error?: string; files?: ExportCard[] }

export const MAX_STEPS = 8;

export async function runAgent(deps: {
  store: RunStore;
  model: ModelClient;
  /** Called when no provider is eligible: the run is queued and the owner is told once per day. */
  onNoProvider?: (info: { runId: string; agentId: string; tenantId: string | null }) => void | Promise<void>;
}, agent: Agent, input: { tenantId: string | null; trigger: string; prompt: string; actor?: { sub: string; role: string; agencyId: string | null } }): Promise<RunResult> {
  if (!agent.enabled) return { runId: null, status: "disabled", text: "", approvals: [] };
  const { store, model } = deps;
  let used = await store.tokensUsedToday(agent.id);
  const runId = await store.startRun(agent.id, input.tenantId, input.trigger);
  const ctx: ToolContext = { tenantId: input.tenantId, runId, agentId: agent.id, ...(input.actor ? { actor: input.actor } : {}) };
  const log = (action: string, detail: Record<string, unknown>) => store.audit({ runId, agentId: agent.id, tenantId: input.tenantId, action, detail });
  const approvals: string[] = [];
  const exportCards: ExportCard[] = [];
  let exportError: string | undefined;
  const end = async (status: RunStatus, text: string, error?: string): Promise<RunResult> => {
    const reason = error ?? exportError;
    await store.finishRun(runId, status, reason);
    await log("run." + status, reason ? { error: reason } : {});
    return { runId, status, text, approvals, ...(exportCards.length ? { files: exportCards } : {}), ...(reason ? { error: reason } : {}) };
  };
  if (used >= agent.dailyTokenBudget) return end("budget_exceeded", "");

  const specs: ToolSpec[] = agent.tools.map(t => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
  const messages: Message[] = [{ role: "user", content: input.prompt }];
  let text = "";
  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const reply = await model.complete({ model: agent.model, system: agent.system, messages, tools: specs, maxTokens: 2000 });
      await store.addUsage(runId, reply.inputTokens, reply.outputTokens, reply.model ?? agent.model, reply.provider);
      // Re-read today's total (it includes other runs of this agent) and stop before any tool runs once it is spent.
      used = await store.tokensUsedToday(agent.id);
      text = reply.content.filter((b): b is Extract<Block, { type: "text" }> => b.type === "text").map(b => b.text).join("\n");
      // The spend this call accrued can exhaust the budget; stop before reporting a clean finish.
      if (used >= agent.dailyTokenBudget) return end("budget_exceeded", text);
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
          // The assistant hands a report back as a file card; keep the card so the ask response can draw it.
          if (call.name === "exportReport") {
            try {
              const parsed = JSON.parse(out);
              if (parsed && typeof parsed === "object") {
                if (typeof parsed.error === "string") exportError = parsed.error;
                else if (typeof parsed.downloadUrl === "string") exportCards.push(parsed as ExportCard);
              }
            } catch {
              // Not the card JSON: nothing to hand back.
            }
          }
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
    // No eligible provider is a queue condition, not a failure: the job waits for an operator and the owner
    // is alerted once per day. Every other error stays a failed run.
    if (e instanceof NoProviderError) {
      try { await deps.onNoProvider?.({ runId, agentId: agent.id, tenantId: input.tenantId }); }
      catch (alertError) { console.warn("ai runtime: no-provider alert failed:", String((alertError as Error)?.message ?? alertError).slice(0, 300)); }
      return end("queued_no_provider", text, "AI_NO_PROVIDER");
    }
    return end("failed", text, String((e as Error).message).slice(0, 300));
  }
}
