// S1.41 §3 / S1-432: read-only comparison of an explicitly selected contract with a workbook.
// A caller must authorize and load that contract. This module neither selects nor writes a contract.
export type RevisionSource = { sheet: string; cell: string };
export type RevisionRate = { room: string; board: string; from: string; to: string; combination: string;
  amount: string; currency: string; source: RevisionSource };
export type RevisionDifference = { kind: "added" | "removed" | "price" | "currency" | "ambiguous" | "unread";
  system: RevisionRate[]; workbook: RevisionRate[] };

const name = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const date = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const value = new Date(s + "T00:00:00Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === s;
};
/** Exact, scale-independent identity; never rounds a real price difference. */
export function revisionDecimalIdentity(s: string): string | null {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const integer = m[1]!.replace(/^0+(?=\d)/, "");
  const fraction = (m[2] ?? "").replace(/0+$/, "");
  return fraction ? `${integer}.${fraction}` : integer;
}
const cents = (s: string): bigint | null => {
  const parsed = /^(\d{1,14})(?:\.(\d{1,2}))?$/.exec(s);
  return parsed ? BigInt(parsed[1]!) * 100n + BigInt((parsed[2] ?? "").padEnd(2, "0")) : null;
};
const identify = (r: RevisionRate) => JSON.stringify([name(r.room), name(r.board), r.from, r.to, name(r.combination)]);
const valid = (r: RevisionRate) => Boolean(name(r.room) && name(r.board) && name(r.combination) && r.source?.sheet.trim() &&
  /^[A-Z]+[1-9]\d*$/.test(r.source.cell) && date(r.from) && date(r.to) && r.from <= r.to &&
  /^[A-Z]{3}$/.test(r.currency) && cents(r.amount) !== null);
const valueKey = (r: RevisionRate) => r.currency + ":" + cents(r.amount)?.toString();

export function compareContractRevision(system: readonly RevisionRate[], workbook: readonly RevisionRate[]): RevisionDifference[] {
  const changes: RevisionDifference[] = [];
  const before = new Map<string, RevisionRate[]>(), after = new Map<string, RevisionRate[]>();
  const blocked = new Set<string>();
  const index = (rows: readonly RevisionRate[], side: "system" | "workbook", map: Map<string, RevisionRate[]>) => {
    for (const r of rows) {
      const k = identify(r);
      if (!valid(r)) {
        blocked.add(k);
        changes.push({ kind: "unread", system: side === "system" ? [r] : [], workbook: side === "workbook" ? [r] : [] });
        continue;
      }
      const group = map.get(k);
      if (group) group.push(r); else map.set(k, [r]);
    }
  };
  index(system, "system", before);
  index(workbook, "workbook", after);
  for (const k of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    if (blocked.has(k)) continue;
    const left = before.get(k) ?? [], right = after.get(k) ?? [];
    const a = new Set(left.map(valueKey)), b = new Set(right.map(valueKey));
    const kind = a.size > 1 || b.size > 1 ? "ambiguous"
      : !left.length ? "added" : !right.length ? "removed"
      : left[0]!.currency !== right[0]!.currency ? "currency"
      : cents(left[0]!.amount) !== cents(right[0]!.amount) ? "price" : null;
    if (kind) changes.push({ kind, system: left, workbook: right });
  }
  return changes;
}
