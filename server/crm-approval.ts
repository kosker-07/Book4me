// CRM resolution approval guard (S1.21 / S1-189).
// A resolution that causes money out, or a loss, is never applied without approval.
// Operator book: the owner decides. DMC book: that DMC's admin decides.
// Every other resolution step runs automatically and is written to the audit log.

export type Book = "operator" | "dmc";
export type ApproverKind = "owner" | "dmc_admin";
export interface Actor { role: string; agencyId: string | null }

/** Resolution actions that move money out or cause a loss. Canonical snake_case names. */
export const MONEY_OUT_ACTIONS: ReadonlySet<string> = new Set(["refund", "compensation", "loss_making"]);

const OWNER_ROLE = "system_admin";
const DMC_ADMIN_ROLE = "master_agency";

// Tool names are camelCase and may carry a request_ prefix (for example requestRefund):
// normalise them to the canonical resolution action before matching.
const canonical = (action: string): string => {
  const snake = action.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  return snake.startsWith("request_") ? snake.slice("request_".length) : snake;
};

/** Every resolution action the approval surface accepts (canonical snake_case names).
 *  A misspelled money-out action such as "refudn" must never silently skip the approval
 *  guard: anything unknown is refused with 400 before it reaches the book. */
export const RESOLUTION_ACTIONS: ReadonlySet<string> = new Set([
  ...MONEY_OUT_ACTIONS,
  "note",
  "stage_change",
  "assignment",
  "escalation",
  "reminder",
  "survey"
]);

/** True for a known resolution action; camelCase tool names are normalised first. */
export const isResolutionAction = (action: string): boolean => RESOLUTION_ACTIONS.has(canonical(action));

/** True when the resolution action must wait for a human approval on the given book. */
export function requiresApproval(action: string, _book: Book): boolean {
  return MONEY_OUT_ACTIONS.has(canonical(action));
}

/** The approver the book requires for a money-out / loss-making resolution. */
export function approverFor(book: Book): ApproverKind {
  return book === "operator" ? "owner" : "dmc_admin";
}

/** True when the actor is the required approver for this book (and DMC, when the book is a DMC book). */
export function canApprove(actor: Actor, book: Book, dmcId: string | null): boolean {
  if (book === "operator") return actor.role === OWNER_ROLE;
  return actor.role === DMC_ADMIN_ROLE && dmcId !== null && actor.agencyId === dmcId;
}
