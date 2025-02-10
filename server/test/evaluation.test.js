import { test } from "node:test";
import assert from "node:assert/strict";
import { hitRate, meanReciprocalRank } from "../src/evaluation.js";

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
