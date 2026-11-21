// 4ATLAS dispatch. A covered topic goes to one registered agent, which uses only its read tools and answers
// under its own name. An uncovered topic says so instead of guessing; provider choice does not change the answer.
import type { Db } from "./store";
import { pgRunStore } from "./store";
import { runAgent } from "./runtime";
import type { ModelClient } from "./model";
import type { RunResult } from "./runtime";
import { createModelClient } from "./model";
import { loadAgent } from "./agents/runner";
import { PLATFORM_AGENTS } from "./agents/registry";
import type { PlatformAgentId } from "./agents/registry";
import { loadKnowledge } from "./knowledge";

export const AGENT_TOPICS: Record<PlatformAgentId, readonly string[]> = {
  "owner-assistant": ["genel özet", "günlük özet", "özet rapor"],
  reservations: ["rezervasyon", "booking"],
  accounting: ["kredi", "muhasebe", "fatura", "ödeme", "odeme", "tahsilat", "bakiye"],
  contracts: ["sözleşme", "sozlesme", "kontrat"],
  support: ["mail", "posta", "destek", "şikayet", "sikayet", "e-posta"],
  pricing: ["fiyat", "marj", "kâr", "kar marjı", "indirim"],
  operations: ["kontenjan", "allotment", "operasyon", "doluluk"],
  integrations: ["entegrasyon", "hotelbeds", "senkron", "api bağlantı"],
};

export function chooseAgent(question: string): PlatformAgentId | null {
  const text = String(question ?? "").toLocaleLowerCase("tr");
  if (!text.trim()) return null;
  let best: { id: PlatformAgentId; score: number } | null = null;
  for (const agent of PLATFORM_AGENTS) {
    const topics = AGENT_TOPICS[agent.id] ?? [];
    let score = 0;
    for (const topic of topics) if (text.includes(topic)) score += topic.length;
    if (score > 0 && (!best || score > best.score)) best = { id: agent.id, score };
  }
  return best?.id ?? null;
}

export interface DispatchResult {
  covered: boolean;
  agent: PlatformAgentId | null;
  runId: string | null;
  status: RunResult["status"] | "uncovered";
  answer: string;
  error?: string;
}

const knowledgeFor = async (db: Db, question: string): Promise<string> => {
  try {
    return await loadKnowledge(db, { tenantId: null, query: question });
  } catch {
    // A missing migration must not take the dispatcher down; it just answers without the knowledge block.
    return "";
  }
};

export async function dispatchQuestion(
  db: Db,
  question: string,
  options: { model?: ModelClient } = {},
): Promise<DispatchResult> {
  const prompt = String(question ?? "").trim();
  const agentId = chooseAgent(prompt);
  if (!agentId) return { covered: false, agent: null, runId: null, status: "uncovered", answer: "" };

  const definition = PLATFORM_AGENTS.find(a => a.id === agentId)!;
  const agent = await loadAgent(db, agentId);
  if (!agent.enabled) return { covered: true, agent: agentId, runId: null, status: "disabled", answer: "" };

  const knowledge = await knowledgeFor(db, prompt);
  const readOnly = {
    ...agent,
    system: knowledge ? `${agent.system}\n\n${knowledge}` : agent.system,
    tools: agent.tools.filter(tool => tool.risk === "low"),
  };
  const model = options.model ?? createModelClient();
  const result = await runAgent({ store: pgRunStore(db), model }, readOnly, {
    tenantId: null, trigger: "dispatch", prompt,
  });
  const answer = result.status === "done" && result.text ? `${definition.name}: ${result.text}` : result.text;
  return { covered: true, agent: agentId, runId: result.runId, status: result.status, answer, error: result.error };
}
