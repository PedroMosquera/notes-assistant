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
    assert.equal(Object.keys(JSON.parse(await fs.readFile(file, "utf8")).vectors).length, 1);
  });
});

test("drops cached vectors for text that is no longer indexed", async () => {
  await withCacheFile(async (file) => {
    const inner = new WordEmbeddings();
    await cachedEmbeddings(inner, file, "m1").embedDocuments(["one", "two", "three"]);
    await cachedEmbeddings(inner, file, "m1").embedDocuments(["one"]);
    assert.equal(Object.keys(JSON.parse(await fs.readFile(file, "utf8")).vectors).length, 1);
  });
});

test("reports how many chunks were sent to the provider and how many came from the file", async () => {
  await withCacheFile(async (file) => {
    const lines = [];
    const embeddings = cachedEmbeddings(new WordEmbeddings(), file, "m1", { log: (line) => lines.push(line) });
    await embeddings.embedDocuments(["alpha", "beta"]);
    await embeddings.embedDocuments(["alpha", "beta", "gamma", "gamma"]);
    assert.deepEqual(lines, ["embedded 2 new chunks, 0 from the cache", "embedded 1 new chunks, 2 from the cache"]);
  });
});

test("keeps the vectors of finished batches when a later batch fails", async () => {
  await withCacheFile(async (file) => {
    const failing = new WordEmbeddings();
    failing.embedDocuments = async function (texts) {
      if (this.calls.length === 1) throw new Error("provider down");
      return WordEmbeddings.prototype.embedDocuments.call(this, texts);
    };
    const texts = ["one", "two", "three", "four", "five"];
    await assert.rejects(cachedEmbeddings(failing, file, "m1", { batchSize: 2 }).embedDocuments(texts), /provider down/);
    const inner = new WordEmbeddings();
    await cachedEmbeddings(inner, file, "m1", { batchSize: 2 }).embedDocuments(texts);
    assert.deepEqual(inner.calls, [2, 1]);
  });
});

test("sends new text in batches of the given size", async () => {
  await withCacheFile(async (file) => {
    const inner = new WordEmbeddings();
    const texts = Array.from({ length: 5 }, (_, i) => `text ${i}`);
    const out = await cachedEmbeddings(inner, file, "m1", { batchSize: 2 }).embedDocuments(texts);
    assert.deepEqual(inner.calls, [2, 2, 1]);
    assert.deepEqual(out, await Promise.all(texts.map((t) => inner.embedQuery(t))));
  });
});

test("sends at most 100 new texts in one request by default", async () => {
  await withCacheFile(async (file) => {
    const inner = new WordEmbeddings();
    await cachedEmbeddings(inner, file, "m1").embedDocuments(Array.from({ length: 150 }, (_, i) => `text ${i}`));
    assert.deepEqual(inner.calls, [100, 50]);
  });
});

test("a cache file of another shape or version is embedded again instead of read", async () => {
  await withCacheFile(async (file) => {
    await cachedEmbeddings(new WordEmbeddings(), file, "m1").embedDocuments(["one"]);
    const saved = JSON.parse(await fs.readFile(file, "utf8"));
    const vectors = saved.vectors ?? saved;
    for (const content of ["null", "[1, 2]", "7", JSON.stringify(vectors), JSON.stringify({ version: 2, vectors })]) {
      await fs.writeFile(file, content);
      const inner = new WordEmbeddings();
      await cachedEmbeddings(inner, file, "m1").embedDocuments(["one"]);
      assert.deepEqual(inner.calls, [1], content.slice(0, 20));
      assert.equal(JSON.parse(await fs.readFile(file, "utf8")).version, 1);
    }
  });
});

test("a write cut off part way, as by a kill, leaves the previous cache readable", async (t) => {
  await withCacheFile(async (file) => {
    await cachedEmbeddings(new WordEmbeddings(), file, "m1").embedDocuments(["one", "two"]);
    const write = fs.writeFile;
    t.mock.method(fs, "writeFile", async (target, data) => {
      await write(target, data.slice(0, data.length / 2));
      throw new Error("killed");
    });
    await assert.rejects(cachedEmbeddings(new WordEmbeddings(), file, "m1").embedDocuments(["one", "two", "three"]), /killed/);
    t.mock.restoreAll();
    const inner = new WordEmbeddings();
    await cachedEmbeddings(inner, file, "m1").embedDocuments(["one", "two"]);
    assert.deepEqual(inner.calls, []);
  });
});

test("writes the file every ten batches and at the end, not after every batch", async (t) => {
  await withCacheFile(async (file) => {
    const writes = t.mock.method(fs, "writeFile");
    const texts = Array.from({ length: 25 }, (_, i) => `text ${i}`);
    await cachedEmbeddings(new WordEmbeddings(), file, "m1", { batchSize: 1 }).embedDocuments(texts);
    const sizes = writes.mock.calls.map((c) => Object.keys(JSON.parse(c.arguments[1]).vectors).length);
    assert.deepEqual(sizes, [10, 20, 25]);
  });
});

test("flush writes the batches embedded so far while a later one is still out", async () => {
  await withCacheFile(async (file) => {
    const inner = new WordEmbeddings();
    let second;
    const started = new Promise((r) => (second = r));
    const hanging = Object.create(inner);
    hanging.embedDocuments = async (texts) => {
      if (inner.calls.length === 0) return inner.embedDocuments(texts);
      second();
      return new Promise(() => {});
    };
    const cached = cachedEmbeddings(hanging, file, "m1", { batchSize: 2 });
    cached.embedDocuments(["one", "two", "three"]);
    await started;
    await cached.flush();
    const again = new WordEmbeddings();
    await cachedEmbeddings(again, file, "m1").embedDocuments(["one", "two"]);
    assert.deepEqual(again.calls, []);
  });
});

test("a flush after indexing does not bring back vectors for text that was dropped", async () => {
  await withCacheFile(async (file) => {
    const cached = cachedEmbeddings(new WordEmbeddings(), file, "m1", { batchSize: 1 });
    await cached.embedDocuments(["one", "two", "three"]);
    await cached.embedDocuments(["one", "four"]);
    await cached.flush();
    assert.equal(Object.keys(JSON.parse(await fs.readFile(file, "utf8")).vectors).length, 2);
  });
});

test("flush waits for the final write that is still under way", async (t) => {
  await withCacheFile(async (file) => {
    const cached = cachedEmbeddings(new WordEmbeddings(), file, "m1");
    const write = fs.writeFile;
    let written = false;
    let flushed;
    t.mock.method(fs, "writeFile", async (target, data) => {
      setImmediate(() => (flushed = cached.flush().then(() => written)));
      await new Promise((r) => setTimeout(r, 30));
      await write(target, data);
      written = true;
    });
    await cached.embedDocuments(["one"]);
    assert.equal(await flushed, true);
  });
});

test("a cache whose vectors are a string or a number is embedded again instead of crashing", async () => {
  for (const vectors of ['"oops"', "5", "true"]) {
    await withCacheFile(async (file) => {
      await fs.writeFile(file, `{"version":1,"vectors":${vectors}}`);
      const inner = new WordEmbeddings();
      await cachedEmbeddings(inner, file, "m1").embedDocuments(["one"]);
      assert.deepEqual(inner.calls, [1], vectors);
    });
  }
});

test("a cache file that cannot be read for another reason fails loudly instead of re-embedding everything", async () => {
  await withCacheFile(async (file) => {
    await fs.mkdir(file);
    const inner = new WordEmbeddings();
    await assert.rejects(cachedEmbeddings(inner, file, "m1").embedDocuments(["one"]), /EISDIR/);
    assert.deepEqual(inner.calls, []);
  });
});

test("a failed write leaves no temp file behind", async (t) => {
  await withCacheFile(async (file) => {
    t.mock.method(fs, "rename", async () => {
      throw new Error("disk gone");
    });
    await assert.rejects(cachedEmbeddings(new WordEmbeddings(), file, "m1").embedDocuments(["one"]), /disk gone/);
    t.mock.restoreAll();
    assert.deepEqual(await fs.readdir(path.dirname(file)), []);
  });
});
