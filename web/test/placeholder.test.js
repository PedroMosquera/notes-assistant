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
