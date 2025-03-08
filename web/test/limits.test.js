import { test } from "node:test";
import assert from "node:assert/strict";
import { limitNotice, withinServerLimits } from "../src/limits.js";

const thread = (n, text) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: text }));

test("a short conversation has no notice", () => {
  assert.equal(limitNotice(thread(2, "hi"), "next question"), null);
});

test("warns when few messages or little text is left", () => {
  assert.match(limitNotice(thread(17, "hi"), "x"), /almost at its limit/);
  assert.match(limitNotice(thread(5, "a".repeat(2000)), "x"), /almost at its limit/);
  assert.equal(limitNotice(thread(4, "a".repeat(2000)), "x"), null);
  assert.equal(limitNotice(thread(16, "hi"), "x"), null);
});

test("says the conversation is full when the next message cannot be sent", () => {
  assert.match(limitNotice(thread(20, "hi"), "x"), /Start a new conversation/);
  assert.match(limitNotice(thread(6, "a".repeat(2000)), "x"), /Start a new conversation/);
  assert.match(limitNotice(thread(5, "a".repeat(2000)), "a".repeat(1999)), /almost at its limit/);
});

test("the limits are the server's: 20 messages, 2000 characters each, 12000 in total", () => {
  assert.equal(withinServerLimits(thread(20, "hi")), true);
  assert.equal(withinServerLimits(thread(21, "hi")), false);
  assert.equal(withinServerLimits(thread(6, "a".repeat(2000))), true);
  assert.equal(withinServerLimits(thread(1, "a".repeat(2001))), false);
  assert.equal(withinServerLimits(thread(7, "a".repeat(1800))), false);
});

test("an earlier reply may be up to 4000 characters, a question only 2000, as on the server", () => {
  const reply = (n) => [{ role: "user", content: "q" }, { role: "assistant", content: "a".repeat(n) }, { role: "user", content: "and?" }];
  assert.equal(withinServerLimits(reply(4000)), true);
  assert.equal(withinServerLimits(reply(4001)), false);
  assert.equal(withinServerLimits([{ role: "user", content: "a".repeat(2001) }]), false);
});
