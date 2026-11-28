// G-06 (#499, cert item 3.8) — Hotelbeds cancellation windows are destination local time.
// A zone-less `from` must never be read in the SERVER's zone: on a UTC gate an Istanbul window that
// opens at 14:00 local (11:00Z) would otherwise flip 3 h late and we would answer "free" while the
// supplier already charges.
//
// Red-then-green proof without touching this clone:
//   git worktree add -f /tmp/redcheck <fix>^
//   ln -sfn $PWD/node_modules /tmp/redcheck/node_modules
//   cp tests/server/hotelbeds-policy-time.test.ts /tmp/redcheck/tests/server/
//   (cd /tmp/redcheck && TZ=UTC npx tsx --test tests/server/hotelbeds-policy-time.test.ts)
// The worktree cannot import server/suppliers/hotelbeds/policy-time.ts at all: that is the red.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  destinationTimeZone,
  feeAt,
  parseSupplierLocal,
  SUPPLIER_DESTINATION_ZONES,
} from "../../server/suppliers/hotelbeds/policy-time";

const IST = "2026-07-15T14:00:00"; // wall clock in the destination: 11:00Z in July (UTC+3, no DST change)
const MAD_SUMMER = "2026-07-15T14:00:00"; // 12:00Z in July (CEST, UTC+2)
const MAD_WINTER = "2026-01-15T14:00:00"; // 13:00Z in January (CET, UTC+1)
const at = (iso: string) => Date.parse(iso);

test("G-06-1 destinationTimeZone maps the destinations we call and falls back to UTC", () => {
  assert.equal(destinationTimeZone("PMI"), "Europe/Madrid");
  assert.equal(destinationTimeZone("AYT"), "Europe/Istanbul");
  assert.equal(destinationTimeZone(" ayt "), "Europe/Istanbul", "a padded lowercase code must still map");
  for (const unknown of [undefined, null, "", "XXX", "IST"]) {
    assert.equal(destinationTimeZone(unknown), "UTC", `${String(unknown)} must fall back to UTC, never the server zone`);
  }
  assert.ok(Object.keys(SUPPLIER_DESTINATION_ZONES).length >= 2);
});

test("G-06-2 a zone-less window is read as destination local time, not the server zone", () => {
  assert.equal(parseSupplierLocal(IST, "Europe/Istanbul").instant, at("2026-07-15T11:00:00Z"));
  assert.equal(parseSupplierLocal(IST, "Europe/Istanbul").source, "destination");
  // The same wall clock is a different instant in each zone, and Madrid moves with DST:
  // a fixed-offset shortcut is wrong twice a year.
  assert.equal(parseSupplierLocal(MAD_SUMMER, "Europe/Madrid").instant, at("2026-07-15T12:00:00Z"));
  assert.equal(parseSupplierLocal(MAD_WINTER, "Europe/Madrid").instant, at("2026-01-15T13:00:00Z"));
  assert.equal(parseSupplierLocal(IST, "Asia/Dubai").instant, at("2026-07-15T10:00:00Z"), "a no-DST zone is a flat offset");
});

test("G-06-3 a zone-less window with no zone stays UTC so CI never reads the server zone", () => {
  assert.equal(parseSupplierLocal(IST).instant, at("2026-07-15T14:00:00Z"));
  assert.equal(parseSupplierLocal(IST, "UTC").instant, at("2026-07-15T14:00:00Z"));
  assert.equal(parseSupplierLocal(IST, "").instant, at("2026-07-15T14:00:00Z"));
  // An unresolvable zone must degrade to UTC rather than throw or use the server zone.
  const bogus = parseSupplierLocal(IST, "Mars/Olympus_Mons");
  assert.equal(bogus.source, "unknown-zone");
  assert.equal(bogus.instant, at("2026-07-15T14:00:00Z"));
});

test("G-06-4 an explicit offset in the string always wins over the destination", () => {
  assert.deepEqual(parseSupplierLocal("2026-07-15T14:00:00Z", "Europe/Istanbul"),
    { instant: at("2026-07-15T14:00:00Z"), source: "offset" });
  assert.equal(parseSupplierLocal("2026-07-15T14:00:00+05:00", "Europe/Madrid").instant, at("2026-07-15T09:00:00Z"));
  assert.equal(parseSupplierLocal("2026-07-15T14:00:00+0500", "Europe/Madrid").instant, at("2026-07-15T09:00:00Z"));
});

test("G-06-5 an unparseable window returns a null instant instead of a server-zone guess", () => {
  for (const bad of ["", null, undefined, 42, "not a date", "2026-07-15", "2026-07-15T14:00:00+99:00"]) {
    const parsed = parseSupplierLocal(bad, "Europe/Istanbul");
    assert.equal(parsed.instant, null, `${String(bad)} must not produce an instant`);
    assert.equal(parsed.source, "invalid");
  }
});

test("G-06-6 the fee flips at the destination instant, not at the server-clock instant", () => {
  const policy = [{ from: IST, amount: "120.00", currency: "EUR" }];
  // Before 11:00Z the hotel has not charged yet, even though its clock already reads 14:00.
  assert.deepEqual(feeAt(policy, at("2026-07-15T10:59:00Z"), "Europe/Istanbul"), { free: true, fee: { amount: "0.00", currency: "EUR" } });
  assert.deepEqual(feeAt(policy, at("2026-07-15T11:00:00Z"), "Europe/Istanbul"), { free: false, fee: { amount: "120.00", currency: "EUR" } });
  // The old arithmetic flipped at 14:00Z on a UTC gate. G-06 must not.
  assert.equal(feeAt(policy, at("2026-07-15T12:30:00Z"), "Europe/Istanbul").free, false);
  assert.equal(feeAt(policy, at("2026-07-15T12:30:00Z"), "UTC").free, true, "the same policy read in UTC is still free");
});

test("G-06-7 the fee band is the last window that opened; a zero amount stays free", () => {
  const policy = [
    { from: "2026-01-15T14:00:00", amount: "25.00", currency: "EUR" },   // 13:00Z (CET)
    { from: "2026-01-15T20:00:00", amount: "100.00", currency: "EUR" },  // 19:00Z
    { from: "2099-01-01T00:00:00", amount: "120.00", currency: "EUR" },
  ];
  assert.deepEqual(feeAt(policy, at("2026-01-15T12:59:00Z"), "Europe/Madrid"), { free: true, fee: { amount: "0.00", currency: "EUR" } });
  assert.deepEqual(feeAt(policy, at("2026-01-15T13:00:00Z"), "Europe/Madrid"), { free: false, fee: { amount: "25.00", currency: "EUR" } });
  assert.equal(feeAt(policy, at("2026-01-15T19:00:00Z"), "Europe/Madrid").fee.amount, "100.00");
  assert.equal(feeAt(policy, at("2026-06-15T19:00:00Z"), "Europe/Madrid").fee.amount, "100.00", "a future band must never apply");
  // A zero-amount band means free, not a 0.00 charge.
  assert.deepEqual(feeAt([{ from: "2020-01-01T00:00:00", amount: "0.00", currency: "EUR" }], Date.now(), "UTC"),
    { free: true, fee: { amount: "0.00", currency: "EUR" } });
  // Junk entries and an empty policy are free, never a crash.
  assert.equal(feeAt([null, { from: "junk" }, { from: "2026-01-15T14:00:00", amount: "NaN" }], Date.now(), "UTC").free, true);
  assert.equal(feeAt([], Date.now(), "UTC").free, true);
});

test("G-06-8 the last opened band wins even when an earlier window is unparseable", () => {
  const policy = [
    { from: "nonsense", amount: "10.00", currency: "EUR" },
    { from: "2026-01-15T14:00:00", amount: "11.00", currency: "EUR" },
  ];
  assert.equal(feeAt(policy, at("2026-01-15T13:00:00Z"), "Europe/Madrid").fee.amount, "11.00");
});

test("G-06-9 the arithmetic never reads the server zone", () => {
  // The gate runs TZ=UTC; an Istanbul laptop runs TRT. Both must produce the same answer.
  const script = `import assert from "node:assert/strict";
const m = await import(${JSON.stringify(pathToFileURL(process.cwd() + "/server/suppliers/hotelbeds/policy-time.ts").href)});
assert.equal(m.feeAt([{ from: ${JSON.stringify(IST)}, amount: "120.00", currency: "EUR" }],
  Date.parse("2026-07-15T11:00:00Z"), "Europe/Istanbul").free, false);
assert.equal(m.feeAt([{ from: ${JSON.stringify(MAD_WINTER)}, amount: "120.00", currency: "EUR" }],
  Date.parse("2026-01-15T12:59:00Z"), "Europe/Madrid").free, true);
process.stdout.write("zone-independent");`;
  for (const zone of ["UTC", "Europe/Istanbul", "America/Los_Angeles"]) {
    const run = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
      env: { ...process.env, TZ: zone }, encoding: "utf8",
    });
    assert.equal(run.status, 0, `TZ=${zone} failed: ${run.stderr.slice(0, 400)}`);
    assert.match(run.stdout, /zone-independent/, `TZ=${zone} output: ${run.stdout.slice(0, 200)}`);
  }
});
