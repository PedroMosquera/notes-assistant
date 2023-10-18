import { test } from "node:test";
import assert from "node:assert/strict";
import { keyboardHint } from "../src/hints.js";

test("hints at Enter and Shift+Enter when idle, and at Escape while a reply streams", () => {
  assert.equal(keyboardHint("idle"), "Enter sends. Shift+Enter starts a new line.");
  assert.equal(keyboardHint("error"), "Enter sends. Shift+Enter starts a new line.");
  assert.equal(keyboardHint("loading"), "Escape stops the reply.");
});
