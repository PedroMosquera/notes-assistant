import { test } from "node:test";
import assert from "node:assert/strict";
import { copyLabel, copyText } from "../src/clipboard.js";

function fakeDocument(copied) {
  const calls = [];
  const textarea = { style: {}, select: () => calls.push("select"), remove: () => calls.push("remove") };
  return {
    calls,
    textarea,
    createElement: () => textarea,
    body: { append: () => calls.push("append") },
    execCommand: (command) => {
      calls.push(command);
      return copied;
    },
  };
}

test("writes through the Clipboard API when it is available", async () => {
  const written = [];
  const env = { navigator: { clipboard: { writeText: async (t) => written.push(t) } } };
  assert.equal(await copyText("hello", env), true);
  assert.deepEqual(written, ["hello"]);
});

test("falls back to a hidden textarea when the Clipboard API is missing or refuses", async () => {
  for (const navigator of [{}, { clipboard: { writeText: async () => Promise.reject(new Error("denied")) } }]) {
    const document = fakeDocument(true);
    assert.equal(await copyText("hello", { navigator, document }), true);
    assert.equal(document.textarea.value, "hello");
    assert.deepEqual(document.calls, ["append", "select", "copy", "remove"]);
  }
});

test("reports failure instead of throwing when nothing can copy", async () => {
  assert.equal(await copyText("hello", { navigator: {}, document: fakeDocument(false) }), false);
  assert.equal(await copyText("hello", {}), false);
  const throwing = { ...fakeDocument(true), execCommand: () => { throw new Error("blocked"); } };
  assert.equal(await copyText("hello", { navigator: {}, document: throwing }), false);
});

test("removes the textarea even when the copy command fails", async () => {
  const document = fakeDocument(false);
  await copyText("hello", { navigator: {}, document });
  assert.ok(document.calls.includes("remove"));
});

test("only the button that was used says whether the copy worked", () => {
  const state = { key: 2, ok: true };
  assert.equal(copyLabel(state, 2, "Copy"), "Copied");
  assert.equal(copyLabel(state, 3, "Copy"), "Copy");
  assert.equal(copyLabel(state, "all", "Copy all"), "Copy all");
  assert.equal(copyLabel({ key: "all", ok: false }, "all", "Copy all"), "Copy failed");
  assert.equal(copyLabel({ key: null, ok: true }, 0, "Copy"), "Copy");
});
