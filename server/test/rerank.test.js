import { test } from "node:test";
import assert from "node:assert/strict";
import { lexicalScore, nearDuplicate, queryTerms } from "../src/rerank.js";

test("query terms are lower case words without stopwords or short words", () => {
  assert.deepEqual(queryTerms("How do I reset the Router password?"), ["reset", "router", "password"]);
  assert.deepEqual(queryTerms("an of to"), []);
});

test("query terms are unique and keep letters from other languages", () => {
  assert.deepEqual(queryTerms("Viaje viaje a Lisboa, café"), ["viaje", "lisboa", "café"]);
});

test("the score is the share of query terms the text contains as whole words", () => {
  const terms = queryTerms("router password");
  assert.equal(lexicalScore(terms, "The ROUTER password is on the sticker."), 1);
  assert.equal(lexicalScore(terms, "Reset the router."), 0.5);
  assert.equal(lexicalScore(terms, "Nothing here."), 0);
  assert.equal(lexicalScore(terms, "routers and passwords"), 0);
});

test("a query with no usable terms scores nothing", () => {
  assert.equal(lexicalScore([], "anything at all"), 0);
});

const base = "feed the sourdough starter every morning with equal parts flour and water then bake the loaf in a dutch oven at high heat";

test("texts that differ by a word or two in many are near duplicates", () => {
  assert.equal(nearDuplicate(base, base.replace("high", "very high")), true);
  assert.equal(nearDuplicate(base, `${base}\n\n`), true);
  assert.equal(nearDuplicate(base, base.toUpperCase()), true);
});

test("short texts and texts about different things are not near duplicates", () => {
  assert.equal(nearDuplicate("Flight on May 12", "Flight on May 13"), false);
  assert.equal(nearDuplicate(base, "Plant tomatoes and basil after the last frost."), false);
  assert.equal(nearDuplicate("", ""), false);
});

test("texts that share most but not nearly all words are kept apart", () => {
  const a = "one two three four five six seven eight nine ten";
  assert.equal(nearDuplicate(a, "one two three four five six seven eight nine eleven twelve"), false);
  assert.equal(nearDuplicate(a, "one two three four five six alpha beta gamma delta"), false);
});

test("long texts that differ in a date, an amount or a number are kept apart", () => {
  const flight = "the flight to lisbon leaves on friday may 12 from terminal two and we stay in alfama for four nights";
  assert.equal(nearDuplicate(flight, flight.replace("12", "13")), false);
  assert.equal(nearDuplicate(base, `${base} at 240 c`), false);
  assert.equal(nearDuplicate(`${base} at 240 c`, base), false);
  assert.equal(nearDuplicate(`${base} at 240 c`, `${base} at 250 c`), false);
  assert.equal(nearDuplicate(`${base} at 240 c`, `${base} at 240 c too`), true);
});

test("a text of fewer than eight words is never a near duplicate, even of itself", () => {
  assert.equal(nearDuplicate("trip dates and the budget", "trip dates and the budget"), false);
});
