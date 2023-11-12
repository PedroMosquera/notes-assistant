import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { cachedEmbeddings } from "../src/embedding-cache.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

async function withCacheFile(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cache-"));
  try {
    await fn(path.join(dir, "embeddings.json"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("embeds new text once and reads it from the file afterwards", async () => {
  await withCacheFile(async (file) => {
    const inner = new WordEmbeddings();
    const first = await cachedEmbeddings(inner, file, "m1").embedDocuments(["alpha beta", "gamma"]);
    const second = await cachedEmbeddings(inner, file, "m1").embedDocuments(["alpha beta", "gamma"]);
    assert.deepEqual(inner.calls, [2]);
    assert.deepEqual(second, first);
  });
});

test("only embeds the text that changed", async () => {
  await withCacheFile(async (file) => {
    const inner = new WordEmbeddings();
    await cachedEmbeddings(inner, file, "m1").embedDocuments(["one", "two"]);
    const out = await cachedEmbeddings(inner, file, "m1").embedDocuments(["one", "three", "three"]);
    assert.deepEqual(inner.calls, [2, 1]);
    assert.equal(out.length, 3);
    assert.deepEqual(out[1], out[2]);
  });
});

test("a different model name does not reuse cached vectors", async () => {
  await withCacheFile(async (file) => {
    const inner = new WordEmbeddings();
    await cachedEmbeddings(inner, file, "m1").embedDocuments(["one"]);
    await cachedEmbeddings(inner, file, "m2").embedDocuments(["one"]);
    assert.deepEqual(inner.calls, [1, 1]);
  });
});

test("treats a corrupt cache file as empty and rebuilds it", async () => {
  await withCacheFile(async (file) => {
    await fs.writeFile(file, '{"abc": [1, 2');
    const inner = new WordEmbeddings();
    const out = await cachedEmbeddings(inner, file, "m1").embedDocuments(["one"]);
    assert.deepEqual(inner.calls, [1]);
    assert.equal(out.length, 1);
    assert.equal(Object.keys(JSON.parse(await fs.readFile(file, "utf8"))).length, 1);
  });
});

test("drops cached vectors for text that is no longer indexed", async () => {
  await withCacheFile(async (file) => {
    const inner = new WordEmbeddings();
    await cachedEmbeddings(inner, file, "m1").embedDocuments(["one", "two", "three"]);
    await cachedEmbeddings(inner, file, "m1").embedDocuments(["one"]);
    assert.equal(Object.keys(JSON.parse(await fs.readFile(file, "utf8"))).length, 1);
  });
});

test("reports how many chunks were sent to the provider and how many came from the file", async () => {
  await withCacheFile(async (file) => {
    const lines = [];
    const embeddings = cachedEmbeddings(new WordEmbeddings(), file, "m1", (line) => lines.push(line));
    await embeddings.embedDocuments(["alpha", "beta"]);
    await embeddings.embedDocuments(["alpha", "beta", "gamma", "gamma"]);
    assert.deepEqual(lines, ["embedded 2 new chunks, 0 from the cache", "embedded 1 new chunks, 2 from the cache"]);
  });
});
