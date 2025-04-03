import { test } from "node:test";
import assert from "node:assert/strict";
import { costInDollars, smokeRefusal } from "../src/smoke.js";

test("the paid smoke test refuses to run without --yes or without a key", () => {
  assert.match(smokeRefusal({ argv: [], env: { OPENAI_API_KEY: "sk-x" } }), /one real request to OpenAI, which is billed\. Run it with --yes/);
  assert.match(smokeRefusal({ argv: ["--yes"], env: {} }), /OPENAI_API_KEY is not set/);
  assert.match(smokeRefusal({ argv: ["--yes"], env: { OPENAI_API_KEY: "  " } }), /OPENAI_API_KEY is not set/);
  assert.match(smokeRefusal({ argv: ["yes", "-y"], env: { OPENAI_API_KEY: "sk-x" } }), /--yes/);
  assert.equal(smokeRefusal({ argv: ["--yes"], env: { OPENAI_API_KEY: "sk-x" } }), null);
});

test("a refusal never repeats the key", () => {
  for (const argv of [[], ["--yes"]]) assert.ok(!String(smokeRefusal({ argv, env: { OPENAI_API_KEY: "sk-secret-123" } })).includes("sk-secret"));
});

// gpt-4o-mini: $0.15 per million input tokens, $0.60 per million output tokens.
test("the cost is worked out from the tokens at the gpt-4o-mini prices", () => {
  assert.equal(costInDollars({ input: 1_000_000, output: 0 }), 0.15);
  assert.equal(costInDollars({ input: 0, output: 1_000_000 }), 0.6);
  assert.ok(Math.abs(costInDollars({ input: 200, output: 512 }) - 0.0003372) < 1e-12);
});
