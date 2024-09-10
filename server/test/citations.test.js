import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyCitations } from "../src/citations.js";

const notes = [
  { source: "lisbon-trip.md", text: "Flights", heading: "Trip > Flights" },
  { source: "lisbon-trip.md", text: "Hotel", heading: "Trip > Hotel" },
  { source: "reading.md", text: "Books" },
];

test("keeps citations of notes the model was given, with the section it was shown", () => {
  const result = verifyCitations(
    [
      { source: "lisbon-trip.md", section: "Trip > Flights" },
      { source: "reading.md", section: null },
    ],
    { notes }
  );
  assert.deepEqual(result, {
    citations: [{ source: "lisbon-trip.md", section: "Trip > Flights" }, { source: "reading.md" }],
    dropped: 0,
  });
});

test("drops a citation of a note the model was not given and counts it", () => {
  const result = verifyCitations([{ source: "secret.md", section: null }, { source: "reading.md", section: null }], { notes });
  assert.deepEqual(result, { citations: [{ source: "reading.md" }], dropped: 1 });
});

test("keeps the note but not a section the model was never shown for it", () => {
  const result = verifyCitations(
    [
      { source: "lisbon-trip.md", section: "Trip > Packing" },
      { source: "reading.md", section: "Trip > Flights" },
    ],
    { notes }
  );
  assert.deepEqual(result.citations, [{ source: "lisbon-trip.md" }, { source: "reading.md" }]);
});

test("accepts a note the model read in full under the name it was shown", () => {
  const result = verifyCitations([{ source: "garden_.md", section: null }], { notes, read: ["garden_.md"] });
  assert.deepEqual(result, { citations: [{ source: "garden_.md" }], dropped: 0 });
});

test("a note that was both retrieved and read keeps the sections it was shown", () => {
  const result = verifyCitations([{ source: "lisbon-trip.md", section: "Trip > Hotel" }], { notes, read: ["lisbon-trip.md"] });
  assert.deepEqual(result.citations, [{ source: "lisbon-trip.md", section: "Trip > Hotel" }]);
});

test("compares names as the model saw them, escaped, and never returns a raw one", () => {
  const odd = [{ source: 'a"b.md', text: "x", heading: 'Say "hi"' }];
  assert.deepEqual(verifyCitations([{ source: 'a"b.md', section: null }], { notes: odd }), { citations: [], dropped: 1 });
  assert.deepEqual(verifyCitations([{ source: "a_b.md", section: "Say _hi_" }], { notes: odd }).citations, [
    { source: "a_b.md", section: "Say _hi_" },
  ]);
});

test("lists a note and section once however often the model cites it", () => {
  const result = verifyCitations(
    [
      { source: "reading.md", section: null },
      { source: "reading.md", section: null },
      { source: "reading.md", section: "Made up" },
    ],
    { notes }
  );
  assert.deepEqual(result.citations, [{ source: "reading.md" }]);
});

test("has no verified citations when nothing was given", () => {
  assert.deepEqual(verifyCitations([{ source: "reading.md", section: null }], { notes: [] }), { citations: [], dropped: 1 });
  assert.deepEqual(verifyCitations([], { notes }), { citations: [], dropped: 0 });
});
