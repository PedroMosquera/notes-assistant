import { test } from "node:test";
import assert from "node:assert/strict";
import { lexicalScore, queryTerms } from "../src/rerank.js";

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
