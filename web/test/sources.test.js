import { test } from "node:test";
import assert from "node:assert/strict";
import { addSource, citationLabel, citationsText, describeCitations, describeSources } from "../src/sources.js";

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

test("names a cited note with its section when it has one", () => {
  assert.equal(citationLabel({ source: "lisbon-trip.md", section: "Trip > Flights" }), "lisbon-trip.md (Trip > Flights)");
  assert.equal(citationLabel({ source: "reading.md" }), "reading.md");
});

test("lists every citation, and says so when the answer has none that could be verified", () => {
  assert.equal(
    describeCitations([{ source: "a.md", section: "X" }, { source: "b.md" }, { source: "c.md" }, { source: "d.md" }]),
    "Cited: a.md (X), b.md, c.md and d.md"
  );
  assert.equal(describeCitations([{ source: "a.md" }]), "Cited: a.md");
  assert.equal(describeCitations([]), "No verified citations.");
});

test("the copied citations are one per line, with the section in brackets", () => {
  assert.equal(citationsText([{ source: "a.md", section: "Flights" }, { source: "b.md" }]), "a.md (Flights)\nb.md");
  assert.equal(citationsText([]), "");
});
