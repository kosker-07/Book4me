// S1-048 — the DMC own-domain right (S1.5 step 1, owner decision 26 Nov; brand rules S1.7).
//
// The own-domain right is used ONLY when all three hold:
//   the current DMC contract version grants the right (dmc_contracts.own_domain_right),
//   the operator switched it on (dmc_onboarding.own_domain_enabled),
//   the DMC proved control of the hostname through a _bed4book.<domain> TXT record.
// Without all three the address handed out stays the standard <slug>.bed4book.com. An unverified
// domain never becomes active. A suspend closes both addresses; a resume restores the verified one.
//
// DNS/TLS/vhost provisioning stays outside the repository (docs/analysis/O5_admin_gate.md, ruling 5).
// What the app owns is asserted here: the data, the gate and the address it hands out. The TXT lookup
// is injected, so no test reaches the real DNS.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession, hashPassword } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "own-domain-integration-secret-32-chars";

const PASSWORD = "own-domain-secret-1";
const CONTRACT = { startsOn: "2020-01-01", endsOn: "2035-12-31", services: ["Hotel"], currencies: ["EUR"] };

let db: Pool, server: any, base: string;
let admin: string, dmcToken: string, dmcUserId: string, dmcId: string, childToken: string, childId: string;
let packageId: string;
let setTxtResolver: ((fn: ((hostname: string) => Promise<string[][]>) | null) => void) | undefined;
let lastToken = "";
const txtHosts = new Set<string>();

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: r.status, body: parsed, raw };
};

const addUser = async (role: string, agency: string | null, password = PASSWORD) => {
  const id = randomUUID(), email = id + "@test.local";
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
    [id, email, hashPassword(password), role, agency]);
  return { id, email, token: issueSession({ sub: id, role: role as any, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!) };
};

const freshToken = async (userId: string) => {
  const row = (await db.query("SELECT role, agency_id, token_version FROM users WHERE id=$1", [userId])).rows[0];
  return issueSession({ sub: userId, role: row.role, agencyId: row.agency_id, ver: row.token_version }, process.env.SESSION_SECRET!);
};

const openPanel = (id: string) => db.query(
  `UPDATE dmc_onboarding SET contract_signed_bed4book=true, contract_signed_dmc=true,
          documents_approved=4, admin_approved=true, panel_open=true WHERE agency_id=$1`, [id]);

const saveContract = (right: boolean, overrides: Record<string, unknown> = {}) =>
  req("/api/operator/dmcs/" + dmcId + "/contracts", admin, "POST", { ...CONTRACT, ownDomainRight: right, ...overrides });
const readDmc = () => req("/api/operator/dmcs/" + dmcId, admin);
const enable = () => req("/api/operator/dmcs/" + dmcId + "/own-domain/enable", admin, "POST", {});
const disable = () => req("/api/operator/dmcs/" + dmcId + "/own-domain/disable", admin, "POST", {});
const setDomain = (domain: string) => req("/api/dmc/own-domain", dmcToken, "PUT", { domain });
const verifyDomain = () => req("/api/dmc/own-domain/verify", dmcToken, "POST", {});
const suspend = (id: string, reason = "unpaid invoice") =>
  req("/api/admin/agencies/" + id + "/suspend", admin, "POST", { reason });
const resume = (id: string) => req("/api/admin/agencies/" + id + "/resume", admin, "POST");

/** A second, independent DMC with an open panel, to prove tenant isolation. */
const addSecondDmc = async () => {
  const id = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Other DMC','master')", [id]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,$2,$3)",
    [id, "other@dmc.example", "other-dmc"]);
  const user = await addUser("master_agency", id);
  await openPanel(id);
  return { id, token: user.token, userId: user.id };
};

/** The default fake: a hostname "verifies" only while the token on file is the one it holds. */
const standardResolver = async (hostname: string): Promise<string[][]> => {
  if (txtHosts.has(hostname)) return [["bed4book-domain-verification=" + lastToken]];
  const error: any = new Error("ENOTFOUND " + hostname);
  error.code = "ENOTFOUND";
  throw error;
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  const verification = await import("../../server/domain-verification");
  setTxtResolver = verification.setTxtResolver;
  setTxtResolver!(standardResolver);
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  if (skip) return;
  setTxtResolver?.(null);
  await new Promise<void>(r => server.close(() => r()));
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE dmc_onboarding, dmc_contracts, dmc_signatures, dmc_documents, agencies, users, login_attempts, packages CASCADE");
  packageId = randomUUID();
  dmcId = randomUUID();
  childId = randomUUID();
  txtHosts.clear();
  lastToken = "";
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Standard')", [packageId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Acme Travel','master')", [dmcId]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'Acme Child','sub',$2)", [childId, dmcId]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,$2,'acme-travel')", [dmcId, "dmc@dmc.example"]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,$2,'acme-child-1234abcd')", [childId, "child@dmc.example"]);
  const adminUser = await addUser("system_admin", null);
  const dmcUser = await addUser("master_agency", dmcId);
  const childUser = await addUser("sub_agency", childId);
  admin = adminUser.token;
  dmcToken = dmcUser.token;
  dmcUserId = dmcUser.id;
  childToken = childUser.token;
});

test("S1-048a without the contract right the operator switch is refused and the address stays standard", { skip }, async () => {
  // No contract at all: there is no version that grants the right.
  const none = await enable();
  assert.equal(none.status, 409, none.raw);
  assert.equal(none.body.error, "OWN_DOMAIN_NOT_IN_CONTRACT");

  const saved = await saveContract(false);
  assert.equal(saved.status, 201, saved.raw);
  assert.equal(saved.body.ownDomainRight, false);

  // The current version exists but does not give the right.
  const refused = await enable();
  assert.equal(refused.status, 409, refused.raw);
  assert.equal(refused.body.error, "OWN_DOMAIN_NOT_IN_CONTRACT");

  const view = await readDmc();
  assert.equal(view.status, 200);
  assert.equal(view.body.address, "acme-travel.bed4book.com");
  assert.deepEqual(view.body.ownDomain, { right: false, enabled: false, domain: null, verified: false });
});

test("S1-048b right and switch on, but an unverified domain keeps the standard address", { skip }, async () => {
  assert.equal((await saveContract(true)).status, 201);
  await openPanel(dmcId);

  const on = await enable();
  assert.equal(on.status, 200, on.raw);
  assert.equal(on.body.enabled, true);

  const set = await setDomain("Portal.Acme.Example");
  assert.equal(set.status, 200, set.raw);
  assert.equal(set.body.domain, "portal.acme.example");
  assert.equal(set.body.verified, false);
  assert.match(set.body.token, /^b4b-[0-9a-f]{32}$/);
  assert.deepEqual(set.body.record, {
    name: "_bed4book.portal.acme.example",
    value: "bed4book-domain-verification=" + set.body.token });
  lastToken = set.body.token;

  // Right + switch, no TXT proof yet: the standard address is still the one handed out.
  const view = await readDmc();
  assert.equal(view.body.address, "acme-travel.bed4book.com");
  assert.deepEqual(view.body.ownDomain,
    { right: true, enabled: true, domain: "portal.acme.example", verified: false });

  // Only a real DNS name is accepted; the platform's own zone is never claimable.
  for (const bad of ["not a domain", "https://portal.acme.example", "acme.bed4book.com", "bed4book.com", ""]) {
    const r = await setDomain(bad);
    assert.equal(r.status, 400, bad + " -> " + r.raw);
    assert.equal(r.body.error, "INVALID_DOMAIN");
  }
  // A refused request does not wipe the stored domain.
  assert.equal((await db.query("SELECT own_domain FROM dmc_onboarding WHERE agency_id=$1", [dmcId])).rows[0].own_domain,
    "portal.acme.example");

  const off = await disable();
  assert.equal(off.status, 200, off.raw);
  assert.equal(off.body.enabled, false);
  assert.equal((await readDmc()).body.address, "acme-travel.bed4book.com");
});

test("S1-048c a verified TXT record makes the own domain the handed-out address", { skip }, async () => {
  await saveContract(true);
  await openPanel(dmcId);
  await enable();

  const none = await verifyDomain();
  assert.equal(none.status, 409, none.raw);
  assert.equal(none.body.error, "OWN_DOMAIN_NOT_SET");

  const set = await setDomain("portal.acme.example");
  assert.equal(set.status, 200, set.raw);
  const goodToken = set.body.token;
  txtHosts.add("_bed4book.portal.acme.example");

  // A record with the wrong value proves nothing.
  lastToken = "wrong-token";
  const bad = await verifyDomain();
  assert.equal(bad.status, 409, bad.raw);
  assert.equal(bad.body.error, "OWN_DOMAIN_NOT_VERIFIED");
  assert.equal((await readDmc()).body.address, "acme-travel.bed4book.com");

  lastToken = goodToken;
  const ok = await verifyDomain();
  assert.equal(ok.status, 200, ok.raw);
  assert.equal(ok.body.verified, true);
  assert.equal(ok.body.domain, "portal.acme.example");
  assert.ok(ok.body.verifiedAt);

  const view = await readDmc();
  assert.equal(view.body.address, "portal.acme.example");
  assert.equal(view.body.ownDomain.verified, true);

  // A different domain needs its own proof: changing it clears the verification.
  const moved = await setDomain("shop.acme.example");
  assert.equal(moved.status, 200, moved.raw);
  lastToken = moved.body.token;
  const afterMove = await readDmc();
  assert.equal(afterMove.body.address, "acme-travel.bed4book.com");
  assert.equal(afterMove.body.ownDomain.verified, false);
});

test("S1-048d a suspend closes both addresses and a resume restores the verified own domain", { skip }, async () => {
  await saveContract(true);
  await openPanel(dmcId);
  await enable();
  const set = await setDomain("portal.acme.example");
  lastToken = set.body.token;
  txtHosts.add("_bed4book.portal.acme.example");
  assert.equal((await verifyDomain()).status, 200);
  assert.equal((await readDmc()).body.address, "portal.acme.example");

  const done = await suspend(dmcId);
  assert.equal(done.status, 200, done.raw);
  assert.equal(done.body.active, false);

  // The operator still sees the record, but it hands out no address at all while suspended.
  const closed = await readDmc();
  assert.equal(closed.status, 200);
  assert.equal(closed.body.address, null, "a suspended DMC lists no address, own or standard");
  assert.equal(closed.body.subdomain, "acme-travel");
  assert.equal(closed.body.ownDomain.domain, "portal.acme.example");

  // The DMC's own domain endpoints are closed with its session, and a fresh session is refused too.
  const own = await req("/api/dmc/own-domain", dmcToken, "PUT", { domain: "other.acme.example" });
  assert.equal(own.status, 401, own.raw);
  const fresh = await req("/api/dmc/own-domain", await freshToken(dmcUserId), "PUT", { domain: "other.acme.example" });
  assert.equal(fresh.status, 401, fresh.raw);

  const back = await resume(dmcId);
  assert.equal(back.status, 200, back.raw);
  const open = await readDmc();
  assert.equal(open.body.address, "portal.acme.example", "a resume restores the verified own domain");
  assert.equal(open.body.ownDomain.verified, true);
});

test("S1-048e another tenant cannot set or verify this DMC's domain", { skip }, async () => {
  await saveContract(true);
  await openPanel(dmcId);
  await enable();
  const set = await setDomain("portal.acme.example");
  lastToken = set.body.token;
  txtHosts.add("_bed4book.portal.acme.example");
  assert.equal((await verifyDomain()).status, 200);

  // A sub-agency is not a DMC and is refused by the role gate (403) before any own-DMC lookup,
  // even with its panel open.
  await openPanel(childId);
  const childSet = await req("/api/dmc/own-domain", childToken, "PUT", { domain: "child.acme.example" });
  assert.equal(childSet.status, 403, childSet.raw);
  const childVerify = await req("/api/dmc/own-domain/verify", childToken, "POST", {});
  assert.equal(childVerify.status, 403, childVerify.raw);

  // A second DMC writes only its own record, never this one's.
  const other = await addSecondDmc();
  const otherSet = await req("/api/dmc/own-domain", other.token, "PUT", { domain: "other-tenant.example" });
  assert.equal(otherSet.status, 200, otherSet.raw);
  assert.equal((await db.query("SELECT own_domain FROM dmc_onboarding WHERE agency_id=$1", [dmcId])).rows[0].own_domain,
    "portal.acme.example", "another DMC must not touch this tenant's domain");

  // The operator switch is operator-only: a DMC calling it is refused.
  const denied = await req("/api/operator/dmcs/" + other.id + "/own-domain/enable", dmcToken, "POST", {});
  assert.equal(denied.status, 403, denied.raw);
  assert.equal(denied.body.error, "FORBIDDEN");
});

test("S1-048f a new contract version without the right falls back to the standard address", { skip }, async () => {
  const v1 = await saveContract(true);
  assert.equal(v1.status, 201, v1.raw);
  assert.equal(v1.body.version, 1);
  await openPanel(dmcId);
  await enable();
  const set = await setDomain("portal.acme.example");
  lastToken = set.body.token;
  txtHosts.add("_bed4book.portal.acme.example");
  assert.equal((await verifyDomain()).status, 200);
  assert.equal((await readDmc()).body.address, "portal.acme.example");

  // A contract change runs with the panel closed: an unsigned new version clears both signatures and
  // dmc_onboarding_panel_open_gate requires both while the panel is open. Closing it here is that
  // pre-existing gap (S1-042), which this PR does not change.
  await db.query("UPDATE dmc_onboarding SET panel_open=false WHERE agency_id=$1", [dmcId]);

  // v2 drops the right: the switch and the proof stay, but the right is gone, so the address falls back.
  const v2 = await saveContract(false);
  assert.equal(v2.status, 201, v2.raw);
  assert.equal(v2.body.version, 2);
  assert.equal(v2.body.ownDomainRight, false);
  const dropped = await readDmc();
  assert.equal(dropped.body.address, "acme-travel.bed4book.com", "the latest version no longer grants the right");
  assert.deepEqual(dropped.body.ownDomain,
    { right: false, enabled: true, domain: "portal.acme.example", verified: true });

  // v3 grants it again: the verified own domain is handed out again without a new proof.
  const v3 = await saveContract(true);
  assert.equal(v3.status, 201, v3.raw);
  assert.equal(v3.body.version, 3);
  assert.equal((await readDmc()).body.address, "portal.acme.example");
});

test("S1-048g a domain changed while DNS is being checked is not verified by the old proof", { skip }, async () => {
  await saveContract(true);
  await openPanel(dmcId);
  await enable();
  const set = await setDomain("portal.acme.example");
  assert.equal(set.status, 200, set.raw);
  const oldToken = set.body.token;
  txtHosts.add("_bed4book.portal.acme.example");

  // While the verify handler waits on DNS, another PUT moves the DMC to a new domain.
  setTxtResolver!(async hostname => {
    if (hostname === "_bed4book.portal.acme.example") {
      const moved = await setDomain("racer.acme.example");
      assert.equal(moved.status, 200, moved.raw);
      return [["bed4book-domain-verification=" + oldToken]];
    }
    const error: any = new Error("ENOTFOUND " + hostname);
    error.code = "ENOTFOUND";
    throw error;
  });
  try {
    const raced = await verifyDomain();
    assert.equal(raced.status, 409, raced.raw);
    assert.equal(raced.body.error, "OWN_DOMAIN_NOT_SET");

    const view = await readDmc();
    assert.equal(view.body.ownDomain.domain, "racer.acme.example");
    assert.equal(view.body.ownDomain.verified, false, "the old proof must not verify the new domain");
    assert.equal(view.body.address, "acme-travel.bed4book.com");
  } finally {
    setTxtResolver!(standardResolver);
  }
});

test("S1-048h a hostname taken in another letter case is refused", { skip }, async () => {
  await saveContract(true);
  await openPanel(dmcId);
  await enable();
  const first = await setDomain("Panel.Example.com");
  assert.equal(first.status, 200, first.raw);
  assert.equal(first.body.domain, "panel.example.com", "stored lower-cased");

  const other = await addSecondDmc();
  const dup = await req("/api/dmc/own-domain", other.token, "PUT", { domain: "panel.example.com" });
  assert.equal(dup.status, 409, dup.raw);
  assert.equal(dup.body.error, "DOMAIN_TAKEN");
  const dupCase = await req("/api/dmc/own-domain", other.token, "PUT", { domain: "PANEL.EXAMPLE.COM" });
  assert.equal(dupCase.status, 409, dupCase.raw);
  assert.equal(dupCase.body.error, "DOMAIN_TAKEN");
});

test("S1-048i verification is refused when the operator switch is off", { skip }, async () => {
  // A DMC may write a hostname while the panel is open, regardless of the right or the switch.
  await saveContract(true);
  await openPanel(dmcId);
  const set = await setDomain("portal.acme.example");
  assert.equal(set.status, 200, set.raw);
  lastToken = set.body.token;
  txtHosts.add("_bed4book.portal.acme.example");

  // The TXT record is correct, but the switch is off, so the proof must not be accepted.
  const noSwitch = await verifyDomain();
  assert.equal(noSwitch.status, 409, noSwitch.raw);
  assert.equal(noSwitch.body.error, "OWN_DOMAIN_NOT_ALLOWED");
  assert.equal((await readDmc()).body.ownDomain.verified, false);
});

test("S1-048i2 verification is refused when the contract right is off", { skip }, async () => {
  // A version without the right, a hostname on file and the switch left on. The switch-on/no-right
  // state is set up directly: a contract change needs a closed panel, which would block the DMC routes.
  await saveContract(false);
  await openPanel(dmcId);
  const set = await setDomain("moved.acme.example");
  assert.equal(set.status, 200, set.raw);
  lastToken = set.body.token;
  txtHosts.add("_bed4book.moved.acme.example");
  await db.query("UPDATE dmc_onboarding SET own_domain_enabled=true WHERE agency_id=$1", [dmcId]);

  const noRight = await verifyDomain();
  assert.equal(noRight.status, 409, noRight.raw);
  assert.equal(noRight.body.error, "OWN_DOMAIN_NOT_ALLOWED");
  assert.equal((await readDmc()).body.ownDomain.verified, false);
});

test("S1-048j switching off frees a hostname that was never verified", { skip }, async () => {
  await saveContract(true);
  await openPanel(dmcId);
  await enable();
  assert.equal((await setDomain("free-me.example")).status, 200);

  const other = await addSecondDmc();
  const taken = await req("/api/dmc/own-domain", other.token, "PUT", { domain: "free-me.example" });
  assert.equal(taken.status, 409, taken.raw);
  assert.equal(taken.body.error, "DOMAIN_TAKEN");

  // The operator switches the first DMC off: the unproved name is released and another DMC can take it.
  assert.equal((await disable()).status, 200);
  assert.equal(
    (await db.query("SELECT own_domain FROM dmc_onboarding WHERE agency_id=$1", [dmcId])).rows[0].own_domain, null);
  const freed = await req("/api/dmc/own-domain", other.token, "PUT", { domain: "free-me.example" });
  assert.equal(freed.status, 200, freed.raw);
});
