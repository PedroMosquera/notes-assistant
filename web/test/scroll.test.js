import { test } from "node:test";
import assert from "node:assert/strict";
import { isNearBottom, scrollToBottom } from "../src/scroll.js";

test("follows the reply while the reader is at or near the bottom", () => {
  assert.equal(isNearBottom({ scrollY: 900, innerHeight: 100, scrollHeight: 1000 }), true);
  assert.equal(isNearBottom({ scrollY: 800, innerHeight: 100, scrollHeight: 1000 }), true);
});

test("stops following once the reader has scrolled up to read", () => {
  assert.equal(isNearBottom({ scrollY: 500, innerHeight: 100, scrollHeight: 1000 }), false);
  assert.equal(isNearBottom({ scrollY: 799, innerHeight: 100, scrollHeight: 1000 }), false);
});

test("a page shorter than the window is always at the bottom", () => {
  assert.equal(isNearBottom({ scrollY: 0, innerHeight: 800, scrollHeight: 300 }), true);
});

test("following a reply scrolls to the very bottom, so the sticky form does not cover its last lines", () => {
  const calls = [];
  const env = { document: { documentElement: { scrollHeight: 5000 } }, scrollTo: (options) => calls.push(options) };
  scrollToBottom(env);
  assert.deepEqual(calls, [{ top: 5000 }]);
});
