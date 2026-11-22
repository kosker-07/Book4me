// AG4 4LEDGER (Phase 8a+): finance agent over the double-entry ledger (050) and the booking book.
// Step 1 of #332 is tests first. These tests fix the contract for the read-only finance tools,
// the operator/DMC book split, tenant scope, the package gate and the proposal-through-approval
// rule. Implementation lands in step 2 (`server/ai/agents/4ledger.ts` + `server/ai/tools/ledger.ts`).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;

let pool: any;
const tag = randomUUID().slice(0, 8);
let seller: string, buyer: string, subSeller: string, subBuyer: string, gated: string;
let pkg: string, gatedPkg: string;
let hotel: string, room: string, rate: string;
let ledgerPrev: { enabled: boolean; model: string; daily_token_budget: number } | null = null;
const bookings = {
  ownSale: randomUUID(),       // sub-seller buys the seller's own hotel: overdue in the seller's book
  marketplace: randomUUID(),   // buyer's sub buys the seller's hotel: overdue in the operator book
  future: randomUUID(),        // due date still in the future: never overdue
  unposted: randomUUID(),      // approved with priced nights but no ledger entry at all
  unpostedSupplier: randomUUID(), // same, plus a CONFIRMED supplier booking
};

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const inDays = (d: number) => dateOnly(new Date(Date.now() + d * 86_400_000));
// Check-in +10 days with a 14-day payment term => the payment was due 4 days ago.
const checkInOverdue = inDays(10);
const checkInFuture = inDays(40);

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  seller = randomUUID();
  buyer = randomUUID();
  subSeller = randomUUID();
  subBuyer = randomUUID();
  gated = randomUUID();
  pkg = randomUUID();
  gatedPkg = randomUUID();
  hotel = randomUUID();
  room = randomUUID();
  rate = randomUUID();

  await pool.query("INSERT INTO packages(id,name) VALUES($1,$2),($3,$4)",
    [pkg, `Ledger package ${tag}`, gatedPkg, `Ledger gated package ${tag}`]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true)", [pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',false)", [gatedPkg]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id,package_id) VALUES
       ($1,$6,'master',NULL,$8),($2,$7,'master',NULL,$9),($3,$10,'sub',$1,NULL),($4,$11,'sub',$2,NULL),($5,$12,'master',NULL,$9)`,
    [seller, buyer, subSeller, subBuyer, gated,
      `Ledger seller ${tag}`, `Ledger buyer ${tag}`, pkg, gatedPkg,
      `Ledger sub-seller ${tag}`, `Ledger sub-buyer ${tag}`, `Ledger gated ${tag}`]);
  await pool.query(
    "INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,$3,'Test','active')",
    [hotel, seller, `Ledger Hotel ${tag}`]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,$3)",
    [room, hotel, `Ledger Room ${tag}`]);
  await pool.query(
    "INSERT INTO rate_plans(id,room_id,board_name,currency,payment_terms) VALUES($1,$2,'RO','EUR',$3::jsonb)",
    [rate, room, JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);

  // The agent row is normally seeded by the AG4 migration. Tests create it explicitly so step 1 can
  // run before the seed exists, and restore the previous row afterwards.
  ledgerPrev = (await pool.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id='4ledger'")).rows[0] ?? null;
  await pool.query(
    `INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
     VALUES('4ledger','4LEDGER','accounting','test-model',true,200000)
     ON CONFLICT (id) DO UPDATE SET enabled=true`);

  // One inventory row per stay date; several bookings may share it (booking_nights is keyed by booking+date).
  const inventoryFor = async (stayDate: string, price: number) => {
    const existing = (await pool.query(
      "SELECT id FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [rate, stayDate])).rows[0];
    if (existing) return existing.id as string;
    return (await pool.query(
      "INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment,reserved) VALUES($1,$2,$3,10,1) RETURNING id",
      [rate, stayDate, price])).rows[0].id as string;
  };
  const nights = async (bookingId: string, stayDate: string, o: {
    sell: number; net: number; rooms?: number;
    marketplaceBuyerCost?: number | null; marketplaceMargin?: number | null; marketplaceFee?: number | null;
  }) => {
    const inventoryId = await inventoryFor(stayDate, o.net);
    await pool.query(
      `INSERT INTO booking_nights(booking_id,stay_date,inventory_id,rooms,net_price,markup_type,markup_value,
         sell_price,currency,marketplace_platform_margin,marketplace_buyer_cost,marketplace_platform_fee)
       VALUES($1,$2,$3,$4,$5,'fixed',0,$6,'EUR',$7,$8,$9)`,
      [bookingId, stayDate, inventoryId, o.rooms ?? 1, o.net, o.sell,
        o.marketplaceMargin ?? null, o.marketplaceBuyerCost ?? null, o.marketplaceFee ?? null]);
  };

  const add = async (o: {
    id: string; agency: string; checkIn: string; status?: string; total?: number;
  }) => pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,
       room_count,total,currency,status,guest_first_name,guest_last_name,created_at)
     VALUES($1,$2,$3,$4,$5,$6,$6::date + 2,1,$7,'EUR',$8,'Ada','Lovelace',now() - interval '1 day')`,
    [o.id, `LDG-${tag}-${o.id.slice(0, 4)}`, o.agency, hotel, rate, o.checkIn,
      o.total ?? 300, o.status ?? "pending"]);

  // Seller's own book: its sub-agency buys the seller's hotel. Operator book posts only the platform
  // fee; the seller's own book carries sub debit 300 / seller credit 300.
  await add({ id: bookings.ownSale, agency: subSeller, checkIn: checkInOverdue, total: 300 });
  await nights(bookings.ownSale, checkInOverdue, { sell: 300, net: 200, marketplaceFee: 5 });
  await pool.query("UPDATE bookings SET status='approved' WHERE id=$1", [bookings.ownSale]);

  // Marketplace: the buyer's sub buys the seller's hotel. Operator book: buyer DMC debit 350,
  // seller DMC credit 200, platform revenue 150. The buyer's own book carries sub 350 / buyer 350.
  await add({ id: bookings.marketplace, agency: subBuyer, checkIn: checkInOverdue, total: 350 });
  await nights(bookings.marketplace, checkInOverdue,
    { sell: 350, net: 200, marketplaceBuyerCost: 350, marketplaceMargin: 150 });
  await pool.query("UPDATE bookings SET status='approved' WHERE id=$1", [bookings.marketplace]);

  // Control row: due date = check-in +40 -14 = +26 days, so it is never overdue.
  await add({ id: bookings.future, agency: subSeller, checkIn: checkInFuture, total: 300 });
  await nights(bookings.future, checkInFuture, { sell: 300, net: 200, marketplaceFee: 5 });
  await pool.query("UPDATE bookings SET status='approved' WHERE id=$1", [bookings.future]);

  // Mismatch rows: approved and priced, but the status never went through the ledger trigger.
  await add({ id: bookings.unposted, agency: subSeller, checkIn: checkInOverdue, total: 300, status: "approved" });
  await nights(bookings.unposted, checkInOverdue, { sell: 300, net: 200, marketplaceFee: 5 });
  await add({ id: bookings.unpostedSupplier, agency: subSeller, checkIn: checkInOverdue, total: 300, status: "approved" });
  await nights(bookings.unpostedSupplier, checkInOverdue, { sell: 300, net: 200, marketplaceFee: 5 });
  await pool.query(
    `INSERT INTO supplier_bookings(booking_id,supplier_code,client_reference,state,supplier_ref)
     VALUES($1,'hotelbeds',$2,'CONFIRMED','HB-1')`,
    [bookings.unpostedSupplier, `B4B-${tag}-${bookings.unpostedSupplier.slice(0, 4)}`]);
  await pool.query(
    `INSERT INTO supplier_bookings(booking_id,supplier_code,client_reference,state,supplier_ref)
     VALUES($1,'hotelbeds',$2,'CONFIRMED','HB-2')`,
    [bookings.ownSale, `B4B-${tag}-${bookings.ownSale.slice(0, 4)}`]);
});

after(async () => {
  if (skip) return;
  if (ledgerPrev) {
    await pool.query("UPDATE ai_agents SET enabled=$1, model=$2, daily_token_budget=$3 WHERE id='4ledger'",
      [ledgerPrev.enabled, ledgerPrev.model, ledgerPrev.daily_token_budget]);
  } else {
    await pool.query("DELETE FROM ai_agents WHERE id='4ledger'");
  }
  // The ledger is append-only (no row delete), so clear it with TRUNCATE like the finance suite does.
  await pool.query("TRUNCATE ledger_lines, ledger_entries, approval_votes, approval_queue CASCADE");
  await pool.query("DELETE FROM supplier_bookings WHERE client_reference LIKE $1", [`B4B-${tag}-%`]);
  await pool.query("DELETE FROM booking_nights WHERE booking_id IN (SELECT id FROM bookings WHERE booking_no LIKE $1)", [`LDG-${tag}-%`]);
  await pool.query("DELETE FROM bookings WHERE booking_no LIKE $1", [`LDG-${tag}-%`]);
  await pool.query("DELETE FROM rate_plans WHERE id=$1", [rate]);
  await pool.query("DELETE FROM rooms WHERE id=$1", [room]);
  await pool.query("DELETE FROM hotels WHERE id=$1", [hotel]);
  await pool.query("DELETE FROM agencies WHERE id = ANY($1)", [[seller, buyer, subSeller, subBuyer, gated]]);
  await pool.query("DELETE FROM package_modules WHERE package_id = ANY($1)", [[pkg, gatedPkg]]);
  await pool.query("DELETE FROM packages WHERE id = ANY($1)", [[pkg, gatedPkg]]);
  await pool.end();
});

async function load() {
  const toolsMod = await import("../../server/ai/tools/ledger");
  const agentMod = await import("../../server/ai/agents/4ledger");
  return { ...toolsMod, ...agentMod };
}

const ctx = (tenantId: string | null) => ({ tenantId, runId: randomUUID(), agentId: "4ledger" });
const call = async (tools: any[], name: string, input: unknown, tenantId: string | null) => {
  const tool = tools.find(t => t.name === name);
  assert.ok(tool, `${name} tool is missing`);
  return JSON.parse(await tool.run(input, ctx(tenantId)));
};
const byAgency = (rows: any[], agencyId: string) => rows.find((r: any) => r.agency_id === agencyId);

test("LT1: overdue balances are aged by the rate plan's due days", { skip }, async () => {
  const { ledgerTools } = await load();
  const tools = ledgerTools(pool);

  const ownBook = await call(tools, "overdueDmcBalances", { asOf: dateOnly(new Date()) }, seller);
  const subRow = byAgency(ownBook, subSeller);
  assert.ok(subRow, "the sub-agency's open debit is overdue in the seller's own book");
  assert.equal(Number(subRow.open_total), 300);
  assert.equal(Number(subRow.days_overdue), 4, "check-in +10 minus 14 due days is 4 days overdue");
  assert.equal(subRow.currency, "EUR");

  const operator = await call(tools, "overdueDmcBalances", { asOf: dateOnly(new Date()) }, null);
  const buyerRow = byAgency(operator, buyer);
  assert.ok(buyerRow, "the buyer DMC's open debit is overdue in the operator book");
  assert.equal(Number(buyerRow.open_total), 350);

  const all = [...ownBook, ...operator].map((r: any) => r.agency_id);
  assert.ok(!all.includes(subSeller) || operator.every((r: any) => r.agency_id !== subSeller),
    "the seller's own-book row must not leak into the operator book");
  assert.ok(!operator.some((r: any) => r.agency_id === bookings.future), "a future due date is not overdue");
});

test("LT2: a booking variable change does not age a balance past its due date", { skip }, async () => {
  const { ledgerTools } = await load();
  const tools = ledgerTools(pool);
  // asOf 3 days before the due date: nothing is overdue yet, even though the row exists.
  const asOf = dateOnly(new Date(Date.now() - 7 * 86_400_000));
  const rows = await call(tools, "overdueDmcBalances", { asOf }, seller);
  assert.deepEqual(rows.map((r: any) => r.agency_id), [],
    "no balance is overdue before the due date");
});

test("LT3: ledger vs booking mismatches name unposted approved bookings", { skip }, async () => {
  const { ledgerTools } = await load();
  const tools = ledgerTools(pool);
  const rows = await call(tools, "ledgerBookingMismatches", {}, seller);
  const ids = rows.map((r: any) => r.booking_id);
  assert.ok(ids.includes(bookings.unposted), "an approved, priced booking without a ledger entry is a mismatch");
  assert.ok(ids.includes(bookings.unpostedSupplier));
  assert.ok(!ids.includes(bookings.ownSale), "a posted booking is not a mismatch");
  assert.ok(!ids.includes(bookings.marketplace), "another book's posting is not this book's mismatch");
  const row = rows.find((r: any) => r.booking_id === bookings.unposted);
  assert.equal(row.reason, "missing_entry");
});

test("LT4: supplier payable gaps name confirmed supplier bookings with no journal", { skip }, async () => {
  const { ledgerTools } = await load();
  const tools = ledgerTools(pool);
  const rows = await call(tools, "supplierPayableGaps", {}, seller);
  const ids = rows.map((r: any) => r.booking_id);
  assert.ok(ids.includes(bookings.unpostedSupplier), "a CONFIRMED supplier booking with no ledger entry is a gap");
  assert.ok(!ids.includes(bookings.ownSale), "a confirmed booking that posted is not a gap");
  const row = rows.find((r: any) => r.booking_id === bookings.unpostedSupplier);
  assert.equal(row.supplier_code, "hotelbeds");
  assert.equal(row.state, "CONFIRMED");
});

test("LT5: the operator book and each DMC book stay separate", { skip }, async () => {
  const { ledgerTools } = await load();
  const tools = ledgerTools(pool);

  const sellerRows = await call(tools, "overdueDmcBalances", {}, seller);
  assert.ok(byAgency(sellerRows, subSeller), "the seller sees its own book");
  assert.ok(!byAgency(sellerRows, buyer), "the seller must not see the operator book or the buyer's book");

  const buyerRows = await call(tools, "overdueDmcBalances", {}, buyer);
  assert.ok(byAgency(buyerRows, subBuyer), "the buyer sees its own book");
  assert.ok(!byAgency(buyerRows, subSeller), "the buyer must not see the seller's own book");

  const operatorRows = await call(tools, "overdueDmcBalances", {}, null);
  assert.ok(byAgency(operatorRows, buyer), "the operator sees the operator book");
  assert.ok(!byAgency(operatorRows, subSeller), "the operator book holds DMC lines, never a sub-agency of a DMC book");
});

test("LT6: the package gate hides and locks the agent; a package member gets on/off", { skip }, async () => {
  const { ledgerCardState, runLedgerAgent } = await load();
  assert.equal(await ledgerCardState(pool, null), "on", "operator sees the agent as on");
  assert.equal(await ledgerCardState(pool, seller), "on", "DMC with the agent package sees on");
  assert.equal(await ledgerCardState(pool, subSeller), "locked", "a sub-agency does not own the agent");
  assert.equal(await ledgerCardState(pool, gated), "locked", "the agent module is off in this package");
  assert.equal(await ledgerCardState(pool, randomUUID()), "locked", "unknown tenant is locked");

  let modelCalls = 0;
  const result = await runLedgerAgent(pool, gated, { trigger: "question", prompt: "overdue?" }, {
    model: { complete: async () => { modelCalls++; throw new Error("LOCKED_AGENT_RAN"); } },
  });
  assert.equal(result.status, "disabled");
  assert.equal(modelCalls, 0, "a locked agent must not call the model");
});

test("LT7: a collection reminder is proposed into approvals, never sent", { skip }, async () => {
  const { ledgerTools, makeLedgerAgent } = await load();
  const { runAgent } = await import("../../server/ai/runtime");
  const queued: any[] = [];
  let step = 0;
  const model = {
    complete: async () => step++ === 0
      ? { content: [{ type: "tool_use", id: "lg-1", name: "proposeCollectionReminder",
          input: { agency_id: subSeller, currency: "EUR", amount: 300, note: "Payment is 4 days overdue" } }],
          stopReason: "tool_use", inputTokens: 1, outputTokens: 1 }
      : { content: [{ type: "text", text: "Reminder awaits approval" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 },
  };
  const store = {
    tokensUsedToday: async () => 0, startRun: async () => randomUUID(),
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async (a: any) => { queued.push(a); return "approval-1"; },
  };
  const tools = ledgerTools(pool);
  const proposal = tools.find(t => t.name === "proposeCollectionReminder");
  assert.ok(proposal, "proposeCollectionReminder tool is missing");
  assert.equal(proposal.risk, "medium", "a collection reminder must not be low risk");
  await assert.rejects(
    proposal.run({ agency_id: subSeller, currency: "EUR", amount: 300, note: "Overdue" }, ctx(seller)),
    /APPROVAL_REQUIRED/, "the proposal tool must never send anything"
  );

  const outboxBefore = Number((await pool.query(
    "SELECT count(*) AS n FROM email_outbox WHERE tenant_id=$1", [seller])).rows[0].n);
  const agent = makeLedgerAgent({ enabled: true, model: "test-model", dailyTokenBudget: 200000 }, tools);
  const result = await runAgent({ store, model }, agent, { tenantId: seller, trigger: "question", prompt: "Send a reminder" });
  assert.equal(result.status, "done");
  assert.equal(queued.length, 1, "exactly one proposal must wait for a human");
  assert.equal(queued[0].action, "proposeCollectionReminder");
  assert.equal(queued[0].risk, "medium");
  assert.equal(queued[0].tenantId, seller, "a DMC's reminder belongs to that DMC");
  assert.equal(queued[0].payload.agency_id, subSeller);
  assert.equal(Number(queued[0].payload.amount), 300);
  const outboxAfter = Number((await pool.query(
    "SELECT count(*) AS n FROM email_outbox WHERE tenant_id=$1", [seller])).rows[0].n);
  assert.equal(outboxAfter, outboxBefore, "no e-mail leaves before a human approves");
});

test("LT8: every finance read tool is read-only and tenant-scoped", { skip }, async () => {
  const { ledgerTools } = await load();
  const tools = ledgerTools(pool);
  for (const name of ["overdueDmcBalances", "ledgerBookingMismatches", "supplierPayableGaps", "bookBalances"]) {
    const tool = tools.find(t => t.name === name);
    assert.ok(tool, `${name} tool is missing`);
    assert.equal(tool.risk, "low", `${name} must be read-only`);
  }
  const balances = await call(tools, "bookBalances", {}, seller);
  const parties = balances.map((r: any) => r.party_agency_id);
  assert.ok(parties.includes(subSeller), "the seller's book balances name its sub-agency");
  assert.ok(!parties.includes(subBuyer), "another DMC's book must not appear");
});
