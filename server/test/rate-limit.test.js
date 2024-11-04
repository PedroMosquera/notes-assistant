import { test } from "node:test";
import assert from "node:assert/strict";
import { createLimiter } from "../src/rate-limit.js";

const clock = (start = 1000) => {
  const c = { t: start, now: () => c.t };
  return c;
};

test("lets limit requests through in a window and refuses the next", () => {
  const c = clock();
  const take = createLimiter({ limit: 3, windowMs: 60_000, now: c.now });
  assert.deepEqual([take(), take(), take()].map((r) => r.ok), [true, true, true]);
  assert.equal(take().ok, false);
});

test("says how long until the oldest request leaves the window, and lets one through then", () => {
  const c = clock();
  const take = createLimiter({ limit: 2, windowMs: 60_000, now: c.now });
  take();
  c.t += 10_000;
  take();
  c.t += 5_000;
  assert.deepEqual(take(), { ok: false, retryAfterMs: 45_000 });
  c.t += 44_999;
  assert.equal(take().ok, false);
  c.t += 1;
  assert.equal(take().ok, true);
  assert.equal(take().ok, false);
});

test("a refused request does not use up the window", () => {
  const c = clock();
  const take = createLimiter({ limit: 1, windowMs: 1000, now: c.now });
  take();
  for (let i = 0; i < 5; i += 1) {
    c.t += 100;
    take();
  }
  c.t = 2000;
  assert.equal(take().ok, true);
});

test("frees every request that has left the window, not one at a time", () => {
  const c = clock();
  const take = createLimiter({ limit: 2, windowMs: 1000, now: c.now });
  take();
  take();
  c.t += 5000;
  assert.deepEqual([take().ok, take().ok], [true, true]);
});

test("by default the wait does not follow the wall clock, which can be set back", (t) => {
  let wall = 1_700_000_000_000;
  t.mock.method(Date, "now", () => wall);
  const take = createLimiter({ limit: 1, windowMs: 1000 });
  assert.equal(take().ok, true);
  wall -= 3_600_000;
  const refused = take();
  assert.equal(refused.ok, false);
  assert.ok(refused.retryAfterMs <= 1000, String(refused.retryAfterMs));
});
