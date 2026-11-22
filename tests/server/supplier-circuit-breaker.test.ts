// S4-002 (#319 step 1) — IN1 supplier circuit breaker, unit contract. Tests first (R7).
// The implementation lands in step 2 as server/suppliers/circuit-breaker.ts.
//
// Contract:
//
//   createBreaker({ failureThreshold = 5, openMs = 60_000, now = Date.now })
//     -> { run(fn), state(), reset() }
//
//   states   "closed" | "open" | "half-open"
//   run(fn)  closed:    invoke fn. Success resets the consecutive-failure count. A failure
//                       increments it, and at failureThreshold the breaker opens and rethrows
//                       the original error (never a wrapped one).
//            open:      while now() - openedAt < openMs, reject with CircuitOpenError without
//                       invoking fn. Once the cooldown elapsed the breaker is half-open.
//            half-open: exactly one probe call is allowed. Probe success closes the breaker;
//                       probe failure re-opens it and restarts the cooldown. A second
//                       concurrent call while the probe is in flight is rejected with
//                       CircuitOpenError and does not invoke fn.
//   state()  reports "half-open" as soon as the cooldown has elapsed, even before the probe.
//   reset()  returns the breaker to "closed" with a zero failure count (per-process state,
//            so tests and a deploy start from a clean slate).
import test from "node:test";
import assert from "node:assert/strict";
import { CircuitOpenError, createBreaker } from "../../server/suppliers/circuit-breaker";

const failing = (message = "supplier down") => async () => { throw new Error(message); };

test("S4-002-1 consecutive failures open the breaker at the threshold and keep the original error", async () => {
  const breaker = createBreaker({ failureThreshold: 3, openMs: 1_000, now: () => 0 });
  assert.equal(breaker.state(), "closed");

  await assert.rejects(breaker.run(failing("first")), /first/);
  await assert.rejects(breaker.run(failing("second")), /second/);
  assert.equal(breaker.state(), "closed", "below the threshold the breaker stays closed");

  await assert.rejects(breaker.run(failing("third")), /third/);
  assert.equal(breaker.state(), "open", "the threshold failure opens the breaker");
});

test("S4-002-2 an open breaker skips the call instantly and rejects with CircuitOpenError", async () => {
  const breaker = createBreaker({ failureThreshold: 1, openMs: 60_000, now: () => 1_000 });
  await assert.rejects(breaker.run(failing()), /supplier down/);
  assert.equal(breaker.state(), "open");

  let calls = 0;
  const error = await breaker.run(async () => { calls += 1; return "ok"; }).then(() => null, (err) => err);
  assert.ok(error instanceof CircuitOpenError, "an open breaker answers with CircuitOpenError");
  assert.equal(calls, 0, "the supplier function is never invoked while open");
  assert.equal(error.retryAfterMs, 60_000, "the error carries the remaining cooldown");
});

test("S4-002-3 after the cooldown a single successful probe closes the breaker", async () => {
  let now = 0;
  const breaker = createBreaker({ failureThreshold: 1, openMs: 5_000, now: () => now });
  await assert.rejects(breaker.run(failing()), /supplier down/);
  assert.equal(breaker.state(), "open");

  now = 4_999;
  assert.equal(breaker.state(), "open", "still inside the cooldown");
  await assert.rejects(breaker.run(async () => "nope"), (err: any) => err instanceof CircuitOpenError);

  now = 5_000;
  assert.equal(breaker.state(), "half-open", "the cooldown elapsed, one probe is allowed");
  const value = await breaker.run(async () => "recovered");
  assert.equal(value, "recovered");
  assert.equal(breaker.state(), "closed", "a successful probe closes the breaker");

  const after = await breaker.run(async () => "still closed");
  assert.equal(after, "still closed", "normal traffic resumes after the probe");
});

test("S4-002-4 a failed probe re-opens the breaker and restarts the cooldown", async () => {
  let now = 0;
  const breaker = createBreaker({ failureThreshold: 2, openMs: 5_000, now: () => now });
  await assert.rejects(breaker.run(failing("a")));
  await assert.rejects(breaker.run(failing("b")));
  assert.equal(breaker.state(), "open");

  now = 5_000;
  assert.equal(breaker.state(), "half-open");
  await assert.rejects(breaker.run(failing("probe")), /probe/);
  assert.equal(breaker.state(), "open", "a failed probe opens the breaker again");

  now = 9_999;
  assert.equal(breaker.state(), "open", "the cooldown restarted at the failed probe");
  now = 10_000;
  assert.equal(breaker.state(), "half-open");
});

test("S4-002-5 a success resets the consecutive-failure count", async () => {
  let failures = 0;
  const breaker = createBreaker({ failureThreshold: 3, openMs: 1_000, now: () => 0 });
  const fail = async () => { failures += 1; throw new Error("down " + failures); };

  await assert.rejects(breaker.run(fail));
  await assert.rejects(breaker.run(fail));
  assert.equal(await breaker.run(async () => "ok"), "ok");
  await assert.rejects(breaker.run(fail));
  await assert.rejects(breaker.run(fail));
  assert.equal(breaker.state(), "closed", "failures before the success do not count after it");
});

test("S4-002-6 half-open admits exactly one probe while the first is in flight", async () => {
  let now = 0;
  const breaker = createBreaker({ failureThreshold: 1, openMs: 1_000, now: () => now });
  await assert.rejects(breaker.run(failing()));
  now = 1_000;

  let release!: (value: string) => void;
  let probes = 0;
  const probe = breaker.run(() => { probes += 1; return new Promise<string>((resolve) => { release = resolve; }); });

  let second = 0;
  await assert.rejects(breaker.run(async () => { second += 1; return "second"; }), (err: any) => err instanceof CircuitOpenError);
  assert.equal(probes, 1, "the probe was invoked once");
  assert.equal(second, 0, "the concurrent call never reached the supplier");

  release("ok");
  assert.equal(await probe, "ok");
  assert.equal(breaker.state(), "closed");
});

test("S4-002-7 defaults are five consecutive failures and a sixty second cooldown", async () => {
  let now = 100;
  const breaker = createBreaker({ now: () => now });
  for (let i = 1; i <= 4; i += 1) {
    await assert.rejects(breaker.run(failing("down " + i)));
    assert.equal(breaker.state(), "closed", "failure " + i + " is below the default threshold");
  }
  await assert.rejects(breaker.run(failing("down 5")));
  assert.equal(breaker.state(), "open");

  now = 100 + 59_999;
  assert.equal(breaker.state(), "open");
  now = 100 + 60_000;
  assert.equal(breaker.state(), "half-open");
});

test("S4-002-8 reset returns the breaker to closed with a clean failure count", async () => {
  const breaker = createBreaker({ failureThreshold: 1, openMs: 60_000, now: () => 0 });
  await assert.rejects(breaker.run(failing()));
  assert.equal(breaker.state(), "open");

  breaker.reset();
  assert.equal(breaker.state(), "closed");
  const error = await breaker.run(failing()).then(() => null, (err) => err as Error);
  assert.match(String(error?.message), /supplier down/, "after reset a real call runs again");
  assert.equal(breaker.state(), "open", "and a failure opens it under the same threshold");
});
