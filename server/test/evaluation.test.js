import { test } from "node:test";
import assert from "node:assert/strict";
import { firstHit, hitRate, meanReciprocalRank } from "../src/evaluation.js";

// A rank is where the first expected note came in the results, 1 for the top,
// or null when it did not come at all.
test("hit rate at k is the share of questions whose note came in the first k", () => {
  const ranks = [1, 2, 3, null];
  assert.equal(hitRate(ranks, 1), 0.25);
  assert.equal(hitRate(ranks, 2), 0.5);
  assert.equal(hitRate(ranks, 3), 0.75);
  assert.equal(hitRate(ranks, 6), 0.75);
});

test("mean reciprocal rank counts a miss as zero", () => {
  assert.equal(meanReciprocalRank([1, 2, 4, null]), (1 + 1 / 2 + 1 / 4 + 0) / 4);
  assert.equal(meanReciprocalRank([null, null]), 0);
  assert.equal(meanReciprocalRank([1, 1]), 1);
});

test("no questions is an error, not a perfect score", () => {
  assert.throws(() => hitRate([], 3), /no questions/);
  assert.throws(() => meanReciprocalRank([]), /no questions/);
});

const chunks = [
  { source: "lisbon-trip.md", heading: "Lisbon trip", text: "Flights" },
  { source: "sourdough.md", heading: "Sourdough > Starter", text: "Feed it" },
  { source: "sourdough.md", heading: "Sourdough > Loaf", text: "500 g flour" },
];

test("the rank is the place of the first chunk from an expected note", () => {
  assert.equal(firstHit(chunks, [{ source: "sourdough.md" }]), 2);
  assert.equal(firstHit(chunks, [{ source: "lisbon-trip.md" }]), 1);
  assert.equal(firstHit(chunks, [{ source: "garden.md" }, { source: "sourdough.md" }]), 2);
  assert.equal(firstHit(chunks, [{ source: "garden.md" }]), null);
});

test("an expected section only counts chunks under that heading", () => {
  assert.equal(firstHit(chunks, [{ source: "sourdough.md", heading: "Sourdough > Loaf" }]), 3);
  assert.equal(firstHit(chunks, [{ source: "sourdough.md", heading: "Sourdough > Oven" }]), null);
});
