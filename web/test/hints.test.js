import { test } from "node:test";
import assert from "node:assert/strict";
import { keyAction, keyboardHint, replyButtonName, saveNotice } from "../src/hints.js";

test("hints at Enter and Shift+Enter when idle, and at Escape while a reply streams", () => {
  assert.equal(keyboardHint("idle"), "Enter sends. Shift+Enter starts a new line.");
  assert.equal(keyboardHint("error"), "Enter sends. Shift+Enter starts a new line.");
  assert.equal(keyboardHint("loading"), "Escape stops the reply.");
});

const key = (k, extra = {}) => ({ key: k, shiftKey: false, isComposing: false, ...extra });

test("Enter sends and Shift+Enter is left to the text field for a new line", () => {
  assert.equal(keyAction(key("Enter"), "idle"), "send");
  assert.equal(keyAction(key("Enter"), "error"), "send");
  assert.equal(keyAction(key("Enter", { shiftKey: true }), "idle"), null);
  assert.equal(keyAction(key("a"), "idle"), null);
});

test("Enter that confirms an input method composition does not send", () => {
  assert.equal(keyAction(key("Enter", { isComposing: true }), "idle"), null);
});

test("Escape that cancels an input method composition does not stop the reply", () => {
  assert.equal(keyAction(key("Escape", { isComposing: true }), "loading"), null);
});

test("Escape stops a streaming reply and does nothing otherwise", () => {
  assert.equal(keyAction(key("Escape"), "loading"), "stop");
  assert.equal(keyAction(key("Escape"), "idle"), null);
});

test("the shown hint names only keys that do something in that state", () => {
  for (const status of ["idle", "loading", "error"]) {
    const hint = keyboardHint(status);
    if (hint.includes("Escape")) assert.equal(keyAction(key("Escape"), status), "stop");
    if (hint.includes("Enter sends")) assert.equal(keyAction(key("Enter"), status), "send");
  }
});

test("warns that the latest changes are lost on close when the browser would not store them", () => {
  // A failed save leaves the copy saved before it, which comes back on reload.
  assert.equal(saveNotice({ failed: true, hasMessages: true }), "The latest changes could not be saved in this browser, so closing the page loses them.");
  assert.equal(saveNotice({ failed: true, hasMessages: false }), null);
  assert.equal(saveNotice({ failed: false, hasMessages: true }), null);
});

// Every reply has a Copy button, so a screen reader listing the buttons needs
// to tell them apart. The name starts with the visible text.
test("the copy buttons of each reply are named after the reply's number", () => {
  const messages = [
    { role: "user", content: "a" },
    { role: "assistant", content: "b" },
    { role: "user", content: "c" },
    { role: "assistant", content: "d" },
  ];
  assert.equal(replyButtonName("Copy", messages, 1), "Copy reply 1");
  assert.equal(replyButtonName("Copied", messages, 3), "Copied reply 2");
  assert.equal(replyButtonName("Copy citations", messages, 3), "Copy citations of reply 2");
});
