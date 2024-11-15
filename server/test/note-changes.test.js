import { test } from "node:test";
import assert from "node:assert/strict";
import { noteChanges, noteHashes } from "../src/note-changes.js";

const note = (source, text) => ({ source, text });

test("hashes depend on the text and not on the order of the notes", () => {
  const a = noteHashes([note("a.md", "one"), note("b.md", "two")]);
  const b = noteHashes([note("b.md", "two"), note("a.md", "one")]);
  assert.deepEqual(a, b);
  assert.notEqual(a.get("a.md"), a.get("b.md"));
  assert.notEqual(noteHashes([note("a.md", "one")]).get("a.md"), noteHashes([note("a.md", "one ")]).get("a.md"));
});

test("a note with the same text under another name is not the same note", () => {
  assert.notDeepEqual(noteHashes([note("a.md", "x")]), noteHashes([note("b.md", "x")]));
});

test("says which notes were added, changed and removed", () => {
  const before = noteHashes([note("keep.md", "same"), note("edit.md", "old"), note("gone.md", "bye")]);
  const after = noteHashes([note("keep.md", "same"), note("edit.md", "new"), note("fresh.md", "hi")]);
  assert.deepEqual(noteChanges(before, after), { added: ["fresh.md"], changed: ["edit.md"], removed: ["gone.md"] });
});

test("no differences gives empty lists", () => {
  const h = noteHashes([note("a.md", "one")]);
  assert.deepEqual(noteChanges(h, new Map(h)), { added: [], changed: [], removed: [] });
});

test("a note named like an object property is an ordinary name", () => {
  const h = noteHashes([note("__proto__", "x"), note("constructor", "y")]);
  assert.deepEqual(noteChanges(new Map(), h), { added: ["__proto__", "constructor"], changed: [], removed: [] });
});
