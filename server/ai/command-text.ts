// S2 A3a T08: the owner's typed text is the only source of a command. This small parser binds the
// approval's action and target to what the owner actually wrote, so a tool call whose action came from
// mail or a document cannot ride the owner path. English and Turkish verbs are both accepted.
export interface ParsedCommand {
  actions: Set<string>;
  uuids: Set<string>;
  percents: number[];
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;
const PERCENT = /(-?\d+(?:[.,]\d+)?)\s*(?:%|percent|yüzde|yuzde)/gi;
const NUMBER_AFTER_PERCENT = /(?:percent|yüzde|yuzde)\s*(-?\d+(?:[.,]\d+)?)/gi;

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

  return { actions, uuids, percents };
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
  // A DMC target binds by name or by its exact id written in the text; nothing else may supply it.
  const uuidTarget = typeof payload.agencyId === "string" && parsed.uuids.has(payload.agencyId.toLowerCase());
  if ((action === "closeDmcForSale" || action === "openDmcForSale") && namedAgencyIds.size === 0 && !uuidTarget) return false;
  if (namedAgencyIds.size > 0 && typeof payload.agencyId === "string" && !namedAgencyIds.has(payload.agencyId.toLowerCase())) return false;
  if (parsed.uuids.size > 0) {
    for (const key of TARGET_KEYS) {
      const value = payload[key];
      if (typeof value === "string" && !parsed.uuids.has(value.toLowerCase())) return false;
    }
  }
  if (parsed.percents.length > 0 && typeof payload.percent === "number" && !parsed.percents.includes(payload.percent)) return false;
  // A margin change must name its new percentage, and its tenant when the payload carries one; a vague
  // "change the margin" names none.
  if (action === "proposeMarginChange") {
    if (typeof payload.percent !== "number" || !parsed.percents.includes(payload.percent)) return false;
    if (typeof payload.agencyId === "string"
      && !parsed.uuids.has(payload.agencyId.toLowerCase())
      && !namedAgencyIds.has(payload.agencyId.toLowerCase())) return false;
  }
  return true;
}
