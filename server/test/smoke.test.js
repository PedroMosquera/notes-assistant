import { test } from "node:test";
import assert from "node:assert/strict";
import { costInDollars, smokeFailure, smokeRefusal } from "../src/smoke.js";

test("the paid smoke test refuses to run without --yes or without a key", () => {
  assert.match(smokeRefusal({ argv: [], env: { OPENAI_API_KEY: "sk-x" } }), /one real request to OpenAI, which is billed\. Run it with --yes/);
  assert.match(smokeRefusal({ argv: ["--yes"], env: {} }), /OPENAI_API_KEY is not set/);
  assert.match(smokeRefusal({ argv: ["--yes"], env: { OPENAI_API_KEY: "  " } }), /OPENAI_API_KEY is not set/);
  for (const argv of [["yes", "-y"], ["--y"], ["--yesterday"], ["--yes=no"]]) assert.match(smokeRefusal({ argv, env: { OPENAI_API_KEY: "sk-x" } }), /--yes/, argv.join(" "));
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

// The paid script is run by hand only. A test that imported or started it
// would spend money on every run. Any quoted string naming it counts, so the
// names are built here from parts.
test("no test, and no server or web module, names the paid smoke script in code", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const names = [["smoke", "paid"].join("-"), ["smoke", "paid"].join(":")];
  const quoted = new RegExp(`["'\`][^"'\`\n]*(${names.join("|")})`);
  const offenders = [];
  for (const dir of ["server/test", "server/test/helpers", "server/src", "web/test", "web/src"]) {
    const base = new URL(`../../${dir}/`, import.meta.url);
    for (const file of await readdir(base)) {
      if (/\.(js|jsx|mjs)$/.test(file) && quoted.test(await readFile(new URL(file, base), "utf8"))) offenders.push(`${dir}/${file}`);
    }
  }
  assert.deepEqual(offenders, []);
});

// A rejected key comes back from OpenAI with a message that quotes part of it.
test("a failed smoke request is reported by code and status, never by the provider's message", () => {
  const rejected = Object.assign(new Error("Incorrect API key provided: sk-secret-123. You can find your API key at ..."), { status: 401 });
  assert.equal(smokeFailure(rejected), "The request failed (auth, status 401): The server's OpenAI key was rejected.");
  const down = Object.assign(new Error("connect ECONNREFUSED"), { cause: { code: "ECONNREFUSED" } });
  assert.equal(smokeFailure(down), "The request failed (unavailable): The model service could not be reached or is down. Try again.");
});
