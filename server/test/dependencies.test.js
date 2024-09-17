import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Since langchain 0.3, @langchain/core is a peer of every langchain package.
// A second copy installs without an error, and then messages made by one copy
// are not recognised by the other.
test("the lockfile has a single copy of @langchain/core", async () => {
  const lock = JSON.parse(await readFile(new URL("../../package-lock.json", import.meta.url), "utf8"));
  const copies = Object.keys(lock.packages).filter((p) => p.endsWith("node_modules/@langchain/core"));
  assert.deepEqual(copies, ["node_modules/@langchain/core"]);
});
