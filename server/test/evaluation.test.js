import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { evaluate, firstHit, formatReport, hitRate, meanReciprocalRank } from "../src/evaluation.js";
import { MAX_EXCERPTS } from "../src/retrieval.js";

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

test("evaluate asks every question at k and scores the ranks", async () => {
  const asked = [];
  const search = async (question, k) => {
    asked.push([question, k]);
    return question === "bread?" ? chunks.slice(1) : chunks;
  };
  const questions = [
    { question: "trip?", expect: [{ source: "lisbon-trip.md" }] },
    { question: "bread?", expect: [{ source: "sourdough.md", heading: "Sourdough > Loaf" }] },
    { question: "garden?", expect: [{ source: "garden.md" }] },
  ];
  const result = await evaluate(search, questions, 6);
  assert.deepEqual(asked, [["trip?", 6], ["bread?", 6], ["garden?", 6]]);
  assert.deepEqual(result.results, [
    { question: "trip?", rank: 1, first: "lisbon-trip.md: Lisbon trip" },
    { question: "bread?", rank: 2, first: "sourdough.md: Sourdough > Starter" },
    { question: "garden?", rank: null, first: "lisbon-trip.md: Lisbon trip" },
  ]);
  assert.deepEqual(result.hitAt, { 1: 1 / 3, 3: 2 / 3, 6: 2 / 3 });
  assert.equal(result.mrr, (1 + 1 / 2) / 3);
});

test("without k, evaluate asks for as many excerpts as a chat gets", async () => {
  const asked = [];
  const result = await evaluate(async (question, k) => (asked.push(k), chunks), [{ question: "trip?", expect: [{ source: "lisbon-trip.md" }] }]);
  assert.deepEqual(asked, [MAX_EXCERPTS]);
  assert.deepEqual(Object.keys(result.hitAt), ["1", "3", String(MAX_EXCERPTS)]);
});

test("a k of 3 scores the top three once", async () => {
  const result = await evaluate(async () => chunks, [{ question: "bread?", expect: [{ source: "sourdough.md" }] }], 3);
  assert.deepEqual(result.hitAt, { 1: 0, 3: 1 });
});

test("the report gives the scores and lists each question that missed the top place with what came first", () => {
  const report = formatReport({
    results: [
      { question: "trip?", rank: 1, first: "lisbon-trip.md: Lisbon trip" },
      { question: "bread?", rank: 2, first: "sourdough.md: Sourdough > Starter" },
      { question: "garden?", rank: null, first: "lisbon-trip.md: Lisbon trip" },
      { question: "nothing?", rank: null, first: null },
    ],
    hitAt: { 1: 1 / 3, 3: 2 / 3, 6: 2 / 3 },
    mrr: 0.5,
  });
  assert.deepEqual(report.split("\n"), [
    "4 questions",
    "hit@1  0.33",
    "hit@3  0.67",
    "hit@6  0.67",
    "MRR    0.50",
    "Not first:",
    "  2     bread?  (first: sourdough.md: Sourdough > Starter)",
    "  miss  garden?  (first: lisbon-trip.md: Lisbon trip)",
    "  miss  nothing?  (nothing found)",
  ]);
});

test("a report where every question came first has no list of misses", () => {
  const report = formatReport({ results: [{ question: "trip?", rank: 1, first: "lisbon-trip.md" }], hitAt: { 1: 1, 3: 1, 6: 1 }, mrr: 1 });
  assert.deepEqual(report.split("\n"), ["1 question", "hit@1  1.00", "hit@3  1.00", "hit@6  1.00", "MRR    1.00"]);
});

test("npm run eval scores the sample notes with no API key set", async () => {
  const server = fileURLToPath(new URL("..", import.meta.url));
  const { stdout } = await promisify(execFile)(process.execPath, ["scripts/eval.js"], { cwd: server, env: { PATH: process.env.PATH } });
  assert.match(stdout, /stand-in/);
  assert.match(stdout, /^hit@1  [01]\.\d\d$/m);
  assert.match(stdout, /^MRR    [01]\.\d\d$/m);
});
