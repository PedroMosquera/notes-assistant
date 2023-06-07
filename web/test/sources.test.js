import { test } from "node:test";
import assert from "node:assert/strict";
import { describeSources } from "../src/sources.js";

test("lists up to three notes and counts the rest", () => {
  assert.equal(describeSources(["a.md"]), "a.md");
  assert.equal(describeSources(["a.md", "b.md"]), "a.md and b.md");
  assert.equal(describeSources(["a.md", "b.md", "c.md"]), "a.md, b.md and c.md");
  assert.equal(describeSources(["a.md", "b.md", "c.md", "d.md", "e.md"]), "a.md, b.md, c.md and 2 more");
});
