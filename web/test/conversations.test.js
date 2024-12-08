import { test } from "node:test";
import assert from "node:assert/strict";
import { UNTITLED, titleFrom } from "../src/conversations.js";

const user = (content) => ({ role: "user", content });
const assistant = (content) => ({ role: "assistant", content });

test("the title is the first question", () => {
  assert.equal(titleFrom([user("When do we fly to Lisbon?"), assistant("Friday."), user("And back?")]), "When do we fly to Lisbon?");
});

test("whitespace in the question is collapsed, so a pasted block reads as one line", () => {
  assert.equal(titleFrom([user("  When   do we\n\nfly\tback? ")]), "When do we fly back?");
});

test("a long question is cut at a word with three dots, within 40 characters", () => {
  const title = titleFrom([user("How long do I bake the sourdough loaf in the Dutch oven at high heat")]);
  assert.equal(title, "How long do I bake the sourdough loaf...");
  assert.ok(title.length <= 40);
  assert.equal(titleFrom([user("x".repeat(100))]), `${"x".repeat(37)}...`);
});

test("a question of exactly 40 characters is kept whole", () => {
  const text = "a".repeat(39) + "b";
  assert.equal(titleFrom([user(text)]), text);
});

test("a conversation with no question has the untitled name", () => {
  assert.equal(titleFrom([]), UNTITLED);
  assert.equal(titleFrom([assistant("hello")]), UNTITLED);
  assert.equal(titleFrom([user("   ")]), UNTITLED);
});

test("a surrogate pair is not cut in half", () => {
  const title = titleFrom([user(`${"x".repeat(30)}${"\u{1F600}".repeat(20)}`)]);
  assert.equal(title, `${"x".repeat(30)}${"\u{1F600}".repeat(7)}...`);
});
