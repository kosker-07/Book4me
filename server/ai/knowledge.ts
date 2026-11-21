// 4ATLAS knowledge base. The owner's rules and specs live in PostgreSQL, scoped to the operator or one DMC.
// Retrieval is keyword/tag matching only: no embeddings, no network call, no new package. Every edit is audited.
import type { Db } from "./store";

export type KnowledgeScope = "operator" | `dmc:${string}`;
export type KnowledgeSource = "spec" | "owner_decision" | "note";
export interface KnowledgeEntry {
  id: string;
  scope: KnowledgeScope;
  source: KnowledgeSource;
  ref: string;
  title: string;
  body: string;
  tags: string[];
  active: boolean;
}
export type KnowledgeInput = Omit<KnowledgeEntry, "id"> & { id?: string };
export interface Actor { userId: string; role: string; tenantId: string | null }

export const DEFAULT_LIMIT = 5;
export const DEFAULT_MAX_CHARS = 1200;

/** Seeded by migration 099. Keep refs and bodies in sync with the INSERT block there. */
export const OPERATOR_RULES: ReadonlyArray<Omit<KnowledgeEntry, "id">> = [
  { scope: "operator", source: "owner_decision", ref: "OD-1", title: "Para çıkışı onay ister", body: "Para çıkışı, iade ve zarar ettiren işlem owner onayı olmadan yapılmaz.", tags: ["para", "onay", "iade"], active: true },
  { scope: "operator", source: "owner_decision", ref: "OD-2", title: "Yanıt otomatik gönderilmez", body: "Ajan yanıtı kendiliğinden göndermez; taslak hazırlar ve insan onayına sunar.", tags: ["mail", "taslak", "onay"], active: true },
  { scope: "operator", source: "owner_decision", ref: "OD-3", title: "Kredi limiti uyarısı", body: "DMC kredi kullanımı %90'ı geçince sahibe kritik uyarı gider.", tags: ["kredi", "limit", "dmc"], active: true },
  { scope: "operator", source: "owner_decision", ref: "OD-4", title: "Kontenjan uyarısı", body: "Satışa açık kontenjan 3'ün altına düşünce kritik uyarı gider.", tags: ["kontenjan", "allotment"], active: true },
  { scope: "operator", source: "owner_decision", ref: "OD-5", title: "AI maliyeti operatör gideridir", body: "AI maliyeti sağlayıcıya borç olarak operatör defterine gider olarak yazılır; platform geliri sayılmaz.", tags: ["maliyet", "muhasebe"], active: true },
  { scope: "operator", source: "spec", ref: "SPEC-1", title: "DMC özel verisi operatöre kapalı", body: "Ajan yalnız platform kayıtlarında çalışır; DMC'ye özel mail, hesap ve kimlik bilgilerine erişmez.", tags: ["dmc", "gizlilik"], active: true },
];

export function scopeForTenant(tenantId: string | null | undefined): KnowledgeScope {
  return tenantId === null || tenantId === undefined || tenantId === "" ? "operator" : `dmc:${tenantId}`;
}

const tokens = (text: string): string[] =>
  text.toLocaleLowerCase("tr").split(/[^\p{L}\p{N}]+/u).filter(t => t.length >= 2);

// Turkish suffix noise ("kredi" vs "kredisi") is acceptable: a prefix match still scores.
const hits = (haystack: string, token: string): boolean => haystack.includes(token);
const worst = (score: number) => score === 0;

export interface RankOptions { scope: KnowledgeScope; limit?: number }

/** Pure, synchronous, deterministic. Scope is applied here as well as in SQL, so a leak needs two bugs. */
export function rankKnowledge(entries: KnowledgeEntry[], query: string, options: RankOptions): KnowledgeEntry[] {
  const scope = options.scope;
  const limit = options.limit ?? DEFAULT_LIMIT;
  const inScope = entries.filter(e => e.active !== false && e.scope === scope);
  const queryTokens = tokens(query ?? "");
  if (!queryTokens.length) return inScope.slice(0, limit);
  const scored = inScope.map((entry, position) => {
    const ref = entry.ref.toLocaleLowerCase("tr");
    const title = entry.title.toLocaleLowerCase("tr");
    const body = entry.body.toLocaleLowerCase("tr");
    const tags = (entry.tags ?? []).map(t => t.toLocaleLowerCase("tr"));
    let score = 0;
    for (const token of queryTokens) {
      if (tags.some(tag => hits(tag, token))) score += 3;
      if (hits(title, token)) score += 2;
      if (hits(ref, token)) score += 2;
      if (hits(body, token)) score += 1;
    }
    return { entry, score, position };
  }).filter(s => !worst(s.score));
  scored.sort((a, b) => b.score - a.score || a.position - b.position);
  return scored.slice(0, limit).map(s => s.entry);
}

/** One line per rule: [ref] title — body. Strictly capped, so the system prompt cannot grow without bound. */
export function knowledgeBlock(entries: KnowledgeEntry[], maxChars: number = DEFAULT_MAX_CHARS): string {
  if (!entries.length) return "";
  const header = "OWNER KNOWLEDGE — apply these rules; they override general habits:";
  const lines = entries.map(e => `[${e.ref}] ${e.title} — ${e.body}`);
  let out = header;
  for (const line of lines) {
    const next = `${out}\n${line}`;
    if (next.length <= maxChars) { out = next; continue; }
    const room = maxChars - out.length - 1;
    if (room > 8) out += `\n${line.slice(0, room - 1)}…`;
    break;
  }
  return out.slice(0, Math.max(0, maxChars));
}

export async function loadKnowledge(
  db: Db,
  options: { tenantId: string | null; query: string; limit?: number; maxChars?: number },
): Promise<string> {
  const scope = scopeForTenant(options.tenantId);
  const rows = (await db.query(
    "SELECT id, scope, source, ref, title, body, tags, active FROM ai_knowledge WHERE active = true AND scope = $1",
    [scope],
  )).rows as KnowledgeEntry[];
  const ranked = rankKnowledge(rows, options.query, { scope, limit: options.limit });
  return knowledgeBlock(ranked, options.maxChars);
}

function assertScope(scope: KnowledgeScope, actor: Actor): void {
  if (scope === "operator") {
    if (actor.role !== "system_admin") throw new Error("SCOPE_FORBIDDEN");
    return;
  }
  const tenant = scope.slice("dmc:".length);
  if (actor.role !== "master_agency" && actor.role !== "sub_agency") throw new Error("SCOPE_FORBIDDEN");
  if (actor.tenantId !== tenant) throw new Error("SCOPE_FORBIDDEN");
}

export async function saveKnowledge(db: Db, input: KnowledgeInput, actor: Actor): Promise<KnowledgeEntry> {
  assertScope(input.scope, actor);
  if (!input.ref || !input.title || !input.body) throw new Error("INVALID_INPUT");
  if (!["spec", "owner_decision", "note"].includes(input.source)) throw new Error("INVALID_INPUT");
  const saved = (await db.query(
    `INSERT INTO ai_knowledge(scope, source, ref, title, body, tags, active, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (scope, ref) DO UPDATE SET source = EXCLUDED.source, title = EXCLUDED.title,
       body = EXCLUDED.body, tags = EXCLUDED.tags, active = EXCLUDED.active, updated_at = now()
     RETURNING id, scope, source, ref, title, body, tags, active`,
    [input.scope, input.source, input.ref, input.title, input.body, input.tags ?? [], input.active !== false, actor.userId],
  )).rows[0] as KnowledgeEntry;
  await db.query(
    "INSERT INTO ai_audit(run_id, agent_id, tenant_id, action, detail) VALUES ($1,$2,$3,$4,$5)",
    [null, "knowledge-base", actor.tenantId, "knowledge.save", JSON.stringify({ scope: input.scope, ref: input.ref, source: input.source })],
  );
  return saved ?? { ...input, id: "" } as KnowledgeEntry;
}
