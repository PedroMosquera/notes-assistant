import { test } from "node:test";
import assert from "node:assert/strict";
import { addSource, describeSources } from "../src/sources.js";

test("lists up to three notes and counts the rest", () => {
  assert.equal(describeSources(["a.md"]), "a.md");
  assert.equal(describeSources(["a.md", "b.md"]), "a.md and b.md");
  assert.equal(describeSources(["a.md", "b.md", "c.md"]), "a.md, b.md and c.md");
  assert.equal(describeSources(["a.md", "b.md", "c.md", "d.md", "e.md"]), "a.md, b.md, c.md and 2 more");
});

test("adds a note that was read to the checked list once, without changing the old list", () => {
  const before = ["a.md"];
  assert.deepEqual(addSource(before, "b.md"), ["a.md", "b.md"]);
  assert.deepEqual(before, ["a.md"]);
  assert.deepEqual(addSource(["a.md", "b.md"], "a.md"), ["a.md", "b.md"]);
  assert.deepEqual(addSource(undefined, "a.md"), ["a.md"]);
});
