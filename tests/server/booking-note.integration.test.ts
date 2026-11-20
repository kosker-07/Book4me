import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { bookingNoteFixture, initialNote, password, revisedNote } from "./fixtures/booking-note";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");

let fixture: Awaited<ReturnType<typeof bookingNoteFixture>>;
let operator: string, owner: string, foreign: string;

async function login(email: string) {
  const response = await fetch(fixture.base + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  assert.equal(response.status, 200);
  return (await response.json()).token as string;
}

function detail(token: string) {
  return fetch(fixture.base + fixture.detailPath, { headers: { authorization: "Bearer " + token } });
}

function patch(token: string, note: string) {
  return fetch(fixture.base + fixture.detailPath + "/note", {
    method: "PATCH",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({ note })
  });
}

async function audits() {
  return (await fixture.pool.query(
    "SELECT actor_id, before, after FROM audit_logs WHERE entity_type = 'booking' AND entity_id = $1 AND action = 'booking.note_updated' ORDER BY id",
    [fixture.booking])).rows;
}

before(async () => {
  if (skip) return;
  fixture = await bookingNoteFixture();
  operator = await login(fixture.operatorEmail);
  owner = await login(fixture.ownerEmail);
  foreign = await login(fixture.foreignEmail);
});
after(async () => { await fixture?.close(); });

test("S1-112n-d rejects more than 2000 characters without a write", { skip }, async () => {
  const result = await patch(operator, "a".repeat(2001));
  assert.equal(result.status, 400);
  assert.equal((await result.json()).error, "NOTE_TOO_LONG");
  assert.equal((await (await detail(operator)).json()).operation_note, initialNote);
  assert.deepEqual(await audits(), []);
});

test("S1-112n-e hides foreign bookings and leaves the note unchanged", { skip }, async () => {
  const result = await patch(foreign, revisedNote);
  assert.equal(result.status, 404);
  assert.equal((await result.json()).error, "BOOKING_NOT_FOUND");
  assert.equal((await (await detail(operator)).json()).operation_note, initialNote);
  assert.deepEqual(await audits(), []);
});

test("S1-112n-b/c records the edit and gives the owning DMC an authorless history entry", { skip }, async () => {
  const result = await patch(operator, "  " + revisedNote + "  ");
  assert.equal(result.status, 200, await result.text());
  assert.deepEqual(await audits(), [{
    actor_id: fixture.operator,
    before: { operation_note: initialNote },
    after: { operation_note: revisedNote }
  }]);
  const response = await detail(owner);
  assert.equal(response.status, 200);
  const booking = await response.json();
  assert.equal(booking.operation_note, revisedNote);
  const change = booking.history.find((row: { action: string }) => row.action === "booking.note_updated");
  assert.ok(change);
  assert.equal(Object.hasOwn(change, "actor_id"), false);
});
