import { test } from "node:test";
import assert from "node:assert/strict";
import { canReindex, describeNotes, describeReindex, emptyThreadText, headerStatus, keyNotice, nextPollDelay, nextSetupCheck, unreachableNotice } from "../src/notes.js";

test("says how many notes are loaded", () => {
  assert.equal(describeNotes({ state: "ready", noteCount: 1 }), "1 note loaded");
  assert.equal(describeNotes({ state: "ready", noteCount: 5 }), "5 notes loaded");
});

test("says when there is no notes folder, no readable note or no answer yet", () => {
  assert.match(describeNotes({ state: "off", noteCount: 0 }), /Replies come from the model alone/);
  assert.match(describeNotes({ state: "ready", noteCount: 0 }), /No notes loaded/);
  assert.equal(describeNotes(null), null);
});

test("says that indexing is under way and that chatting works meanwhile", () => {
  const text = describeNotes({ state: "indexing", noteCount: 0 });
  assert.match(text, /Indexing notes/);
  assert.match(text, /without them/);
});

test("says that the notes could not be loaded", () => {
  assert.match(describeNotes({ state: "failed", noteCount: 0 }), /could not be loaded/);
  assert.match(describeNotes({ state: "failed", noteCount: 0 }), /Check the server log, fix the folder and use Read notes again\. A changed NOTES_DIR needs a server restart\./);
});

test("an older server without a state is read from its count", () => {
  assert.equal(describeNotes({ noteCount: 3 }), "3 notes loaded");
});

test("asks at once, then again only while the notes are indexing", () => {
  assert.equal(nextPollDelay(null, 0), 0);
  assert.equal(nextPollDelay({ state: "indexing" }, 0), 1500);
  for (const info of [{ state: "ready" }, { state: "failed" }, { state: "off" }]) {
    assert.equal(nextPollDelay(info, 0), null);
  }
});

test("a failed request is tried again, later each time up to 30 seconds", () => {
  assert.deepEqual([1, 2, 3, 4].map((n) => nextPollDelay(null, n)), [1500, 3000, 6000, 12000]);
  assert.equal(nextPollDelay(null, 10), 30000);
  assert.equal(nextPollDelay({ state: "ready" }, 1), 1500);
});

test("the empty conversation says what to ask, depending on whether notes are there", () => {
  assert.match(emptyThreadText({ state: "ready", noteCount: 3 }), /Ask a question about your notes/);
  assert.match(emptyThreadText({ state: "ready", noteCount: 3 }), /name the notes/);
  assert.match(emptyThreadText({ state: "indexing", noteCount: 0 }), /once they are indexed/);
  for (const info of [{ state: "off", noteCount: 0 }, { state: "failed", noteCount: 0 }, { state: "ready", noteCount: 0 }, null]) {
    assert.match(emptyThreadText(info), /NOTES_DIR/);
  }
});

test("says that the notes are being read again while the old ones still answer", () => {
  assert.equal(describeNotes({ state: "ready", noteCount: 3, refreshing: true }), "3 notes loaded. Reading the folder again.");
  assert.equal(describeNotes({ state: "failed", noteCount: 0, refreshing: true }), "Reading the notes folder again.");
});

test("keeps asking while the notes are being read again", () => {
  assert.equal(nextPollDelay({ state: "ready", refreshing: true }, 0), 1500);
  assert.equal(nextPollDelay({ state: "ready", refreshing: false }, 0), null);
});

test("offers to read the notes again when they are loaded or failed to load, and not while that runs", () => {
  assert.equal(canReindex({ state: "ready", noteCount: 2 }), true);
  assert.equal(canReindex({ state: "failed", noteCount: 0 }), true);
  for (const info of [null, { state: "off" }, { state: "indexing" }, { state: "ready", refreshing: true }]) {
    assert.equal(canReindex(info), false, JSON.stringify(info));
  }
});

test("sums up what reading the notes again found", () => {
  const none = { added: [], changed: [], removed: [] };
  assert.equal(describeReindex(none), "No notes changed.");
  assert.equal(describeReindex({ ...none, added: ["a.md"] }), "1 note added.");
  assert.equal(describeReindex({ added: ["a.md", "b.md"], changed: ["c.md"], removed: ["d.md"] }), "2 notes added, 1 changed, 1 removed.");
  assert.equal(describeReindex({ ...none, changed: ["a.md", "b.md"], removed: ["c.md", "d.md", "e.md"] }), "2 notes changed, 3 removed.");
});

test("on a server without an OpenAI key the page says so before the first reply fails", () => {
  assert.equal(keyNotice({ key: false }), "The server has no OpenAI key, so replies will fail. Put OPENAI_API_KEY in the .env file in the repository root and restart the server.");
  assert.equal(keyNotice({ key: true }), null);
  assert.equal(keyNotice(null), null, "nothing is said while the answer is unknown");
});

// The first failed poll can be the server still starting.
test("after two failed polls in a row the page says the server does not answer and how to start it", () => {
  assert.equal(unreachableNotice(0), null);
  assert.equal(unreachableNotice(1), null);
  assert.equal(unreachableNotice(2), "The server does not answer. Start it with npm start, or npm run dev:server next to npm run dev:web. This page finds it once it runs.");
  assert.equal(unreachableNotice(7), unreachableNotice(2));
});

// The key notice tells the user to restart the server, so the page asks again
// until the restarted server has a key, and stops asking once it does.
test("the page asks for the setup again only while the server has no key", () => {
  assert.equal(nextSetupCheck(null), null);
  assert.equal(nextSetupCheck({ key: true }), null);
  assert.equal(nextSetupCheck({ key: false }), 5000);
});

// The header line is the page's one status region, so a screen reader hears
// the key notice when it appears too.
test("the header status carries the key notice, but not while the server does not answer", () => {
  const ready = { state: "ready", noteCount: 3 };
  const noKey = { key: false };
  assert.equal(headerStatus({ info: ready, failures: 0, reindex: { busy: false, text: null }, setup: { key: true } }), describeNotes(ready));
  assert.equal(headerStatus({ info: ready, failures: 0, reindex: { busy: false, text: "No notes changed." }, setup: noKey }), `${describeNotes(ready)} No notes changed. ${keyNotice(noKey)}`);
  assert.equal(headerStatus({ info: ready, failures: 0, reindex: { busy: true, text: null }, setup: noKey }), `Reading the notes folder again. ${keyNotice(noKey)}`);
  assert.equal(headerStatus({ info: ready, failures: 2, reindex: { busy: false, text: null }, setup: noKey }), unreachableNotice(2));
});
