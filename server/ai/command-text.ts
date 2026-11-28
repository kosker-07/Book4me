// S2 A3a T08: the owner's typed text is the only source of a command. This small parser binds the
// approval's action and target to what the owner actually wrote, so a tool call whose action came from
// mail or a document cannot ride the owner path. English and Turkish verbs are both accepted.
export interface ParsedCommand {
  actions: Set<string>;
  uuids: Set<string>;
  percents: number[];
  numbers: number[];
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;
const PERCENT = /(-?\d+(?:[.,]\d+)?)\s*(?:%|percent|yüzde|yuzde)/gi;
const NUMBER_AFTER_PERCENT = /(?:percent|yüzde|yuzde)\s*(-?\d+(?:[.,]\d+)?)/gi;
const PLAIN_NUMBER = /-?\d+(?:[.,]\d+)?/g;

const number = (text: string): number => Number(text.replace(",", "."));

export function parseOwnerCommand(text: string): ParsedCommand {
  const lower = text.toLowerCase();
  const actions = new Set<string>();
  if (/\b(close|kapat)\b/.test(lower) && /\b(dmc|acente|agency)\b/.test(lower)) actions.add("closeDmcForSale");
  if (/\b(open|aç|ac)\b/.test(lower) && /\b(dmc|acente|agency)\b/.test(lower)) actions.add("openDmcForSale");
  if (/\b(query|sorgu)\b.*\b(limit|kota)\b/.test(lower)) actions.add("setQueryLimits");
  if (/\b(margin|markup|marj)\b/.test(lower)) actions.add("proposeMarginChange");

  const uuids = new Set<string>();
  for (const match of text.matchAll(UUID)) uuids.add(match[0].toLowerCase());

  const percents: number[] = [];
  for (const match of text.matchAll(PERCENT)) percents.push(number(String(match[1])));
  for (const match of text.matchAll(NUMBER_AFTER_PERCENT)) percents.push(number(String(match[1])));

  // Plain numbers (UUID digits stripped first) bind integer targets such as query limits.
  const numbers: number[] = [];
  for (const match of text.replace(UUID, " ").matchAll(PLAIN_NUMBER)) numbers.push(number(match[0]));

  return { actions, uuids, percents, numbers };
}

const TARGET_KEYS = ["agencyId", "ratePlanId", "bookingId", "hotelId"] as const;

/** True only when the approval's action and target are the ones the owner's text names. */
export function commandBinds(
  action: string,
  payload: Record<string, any>,
  parsed: ParsedCommand,
  namedAgencyIds: Set<string>,
): boolean {
  if (!parsed.actions.has(action)) return false;
  // Every target key the payload carries must be named in the typed text: an agency by its name or UUID,
  // every other id by its exact UUID. A tool call cannot supply a target the owner never wrote.
  for (const key of TARGET_KEYS) {
    const value = payload[key];
    if (typeof value !== "string") continue;
    const low = value.toLowerCase();
    const named = key === "agencyId" ? parsed.uuids.has(low) || namedAgencyIds.has(low) : parsed.uuids.has(low);
    if (!named) return false;
  }
  // A percentage or query-limit value must appear in the text too.
  if (typeof payload.percent === "number" && !parsed.percents.includes(payload.percent)) return false;
  if (action === "setQueryLimits") {
    const limits = payload.limits;
    if (!limits || typeof limits !== "object") return false;
    for (const key of ["perHour", "perDay"] as const) {
      const value = (limits as Record<string, unknown>)[key];
      if (typeof value === "number" && !parsed.numbers.includes(value)) return false;
    }
  }
  // A margin change must name its new percentage, and its tenant when the payload carries one; a vague
  // "change the margin" names none.
  if (action === "proposeMarginChange" && (typeof payload.percent !== "number" || !parsed.percents.includes(payload.percent))) {
    return false;
  }
  return true;
}
