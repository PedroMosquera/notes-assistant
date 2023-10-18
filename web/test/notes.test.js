import { test } from "node:test";
import assert from "node:assert/strict";
import { describeNotes, emptyThreadText, isIndexing } from "../src/notes.js";

test("says how many notes are loaded", () => {
  assert.equal(describeNotes({ state: "ready", noteCount: 1 }), "1 note loaded");
  assert.equal(describeNotes({ state: "ready", noteCount: 5 }), "5 notes loaded");
});

test("says when there is no notes folder, no readable note or no answer yet", () => {
  assert.match(describeNotes({ state: "off", noteCount: 0 }), /Replies come from the model alone/);
  assert.match(describeNotes({ state: "ready", noteCount: 0 }), /No notes loaded/);
  assert.equal(describeNotes(null), null);
  assert.equal(describeNotes({ state: "unknown", noteCount: 0 }), null);
});

test("says that indexing is under way and that chatting works meanwhile", () => {
  const text = describeNotes({ state: "indexing", noteCount: 0 });
  assert.match(text, /Indexing notes/);
  assert.match(text, /without them/);
});

test("says that the notes could not be loaded", () => {
  assert.match(describeNotes({ state: "failed", noteCount: 0 }), /could not be loaded/);
});

test("an older server without a state is read from its count", () => {
  assert.equal(describeNotes({ noteCount: 3 }), "3 notes loaded");
});

test("only the indexing state is polled again", () => {
  assert.equal(isIndexing({ state: "indexing" }), true);
  for (const info of [{ state: "ready" }, { state: "failed" }, { state: "off" }, null]) {
    assert.equal(isIndexing(info), false);
  }
});

test("the empty conversation says what to ask, depending on whether notes are there", () => {
  assert.match(emptyThreadText({ state: "ready", noteCount: 3 }), /Ask a question about your notes/);
  assert.match(emptyThreadText({ state: "ready", noteCount: 3 }), /name the notes/);
  assert.match(emptyThreadText({ state: "indexing", noteCount: 0 }), /once they are indexed/);
  for (const info of [{ state: "off", noteCount: 0 }, { state: "failed", noteCount: 0 }, { state: "ready", noteCount: 0 }, null]) {
    assert.match(emptyThreadText(info), /NOTES_DIR/);
  }
});
