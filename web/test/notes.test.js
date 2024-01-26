import { test } from "node:test";
import assert from "node:assert/strict";
import { describeNotes, emptyThreadText, nextPollDelay } from "../src/notes.js";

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
  assert.match(describeNotes({ state: "failed", noteCount: 0 }), /Check NOTES_DIR and the server log, then restart the server\./);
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
