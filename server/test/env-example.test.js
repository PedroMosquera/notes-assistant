import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

// cp .env.example .env is the setup step, so a setting missing from it is one
// nobody finds. Only names are compared, never values.
test(".env.example names every setting the server reads", async () => {
  const src = new URL("../src/", import.meta.url);
  const read = new Set(["OPENAI_API_KEY"]);
  for (const file of await readdir(src)) {
    for (const [, name] of (await readFile(new URL(file, src), "utf8")).matchAll(/env\.([A-Z][A-Z0-9_]*)/g)) read.add(name);
  }
  const example = await readFile(new URL("../../.env.example", import.meta.url), "utf8");
  const listed = new Set([...example.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map(([, name]) => name));
  assert.deepEqual([...read].filter((name) => !listed.has(name)), []);
});
