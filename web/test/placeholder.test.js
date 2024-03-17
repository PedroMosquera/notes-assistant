import { test } from "node:test";
import assert from "node:assert/strict";
import { placeholderText } from "../src/hints.js";

test("an empty reply says what it is waiting for", () => {
  assert.equal(placeholderText({ role: "assistant", content: "" }), "Waiting for the model");
  assert.equal(placeholderText({ role: "assistant", content: "", reading: "a.md" }), "Reading a.md");
});

test("a reply that has text needs no placeholder", () => {
  assert.equal(placeholderText({ role: "assistant", content: "Hi", reading: "a.md" }), null);
});

import { replyNote } from "../src/hints.js";

test("a reply that stopped early says why", () => {
  assert.equal(replyNote({ partial: "stopped" }), "Stopped.");
  assert.equal(replyNote({ partial: "error" }), "The reply was cut off.");
  assert.equal(replyNote({}), null);
});

test("a reply that reached the length limit says so", () => {
  assert.equal(replyNote({ cut: "length" }), "The reply reached its length limit. Ask for the rest to continue.");
});
