import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("the lockfile has a single copy of @langchain/core", async () => {
  const lock = JSON.parse(await readFile(new URL("../../package-lock.json", import.meta.url), "utf8"));
  const copies = Object.keys(lock.packages).filter((p) => p.endsWith("node_modules/@langchain/core"));
  assert.deepEqual(copies, ["node_modules/@langchain/core"]);
});

test("the lockfile has path-to-regexp 0.1.12 or later", async () => {
  const lock = JSON.parse(await readFile(new URL("../../package-lock.json", import.meta.url), "utf8"));
  const [major, minor, patch] = lock.packages["node_modules/path-to-regexp"].version.split(".").map(Number);
  assert.equal(major, 0);
  assert.equal(minor, 1);
  assert.ok(patch >= 12, `path-to-regexp 0.1.${patch}`);
});
