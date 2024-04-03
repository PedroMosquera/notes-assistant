import { test } from "node:test";
import assert from "node:assert/strict";
import { liveStatus, placeholderText } from "../src/hints.js";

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

test("tells a screen reader what the reply is waiting for, and whether a copy worked", () => {
  const waiting = { role: "assistant", content: "", reading: "a.md" };
  assert.equal(liveStatus({ status: "loading", last: waiting, copied: { key: null, ok: true } }), "Reading a.md");
  assert.equal(liveStatus({ status: "idle", last: { role: "assistant", content: "x" }, copied: { key: 3, ok: true } }), "Copied");
  assert.equal(liveStatus({ status: "idle", last: undefined, copied: { key: "all", ok: false } }), "Copy failed");
  assert.equal(liveStatus({ status: "idle", last: undefined, copied: { key: null, ok: true } }), "");
  assert.equal(liveStatus({ status: "idle", last: undefined, copied: { key: 0, ok: true } }), "Copied");
});
