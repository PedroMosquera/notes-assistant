import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";

// The model name is part of the key because vectors from different models are
// not comparable, so a changed model must miss instead of returning old vectors.
const keyFor = (model, text) =>
  createHash("sha256").update(`${model}\0${text}`).digest("hex");

const VERSION = 1;

// A file this version did not write, or cannot read, costs one new embedding
// of every chunk instead of stopping the server.
async function readCache(file) {
  try {
    const saved = JSON.parse(await fs.readFile(file, "utf8"));
    const vectors = saved?.version === VERSION ? saved.vectors : null;
    return vectors && typeof vectors === "object" ? vectors : {};
  } catch (err) {
    if (err.code === "ENOENT" || err instanceof SyntaxError) return {};
    throw err;
  }
}

// A kill during a write must leave the old file whole, since a file that does
// not parse costs a new embedding of every chunk. rename swaps it in one step.
async function writeCache(file, vectors) {
  const temp = `${file}.tmp`;
  try {
    await fs.writeFile(temp, JSON.stringify({ version: VERSION, vectors }));
    await fs.rename(temp, file);
  } catch (err) {
    await fs.rm(temp, { force: true });
    throw err;
  }
}

// Wraps an embeddings object so text that was embedded before is read from
// the file instead of being sent to the provider again. New text is sent in
// batches. The file is written every writeEvery batches, when a batch fails and
// at the end, so a failure or a kill costs at most the batches since the last
// write. Each write is the whole file, which is why it is not done per batch.
// flush writes the batches done so far, for a server that is shutting down.
export function cachedEmbeddings(embeddings, file, model, { log = () => {}, batchSize = 100, writeEvery = 10 } = {}) {
  let cache;
  let unwritten = 0;
  // flush can run while a batch is being written, and both use one temp file.
  let writing = Promise.resolve();
  const save = (vectors) => (writing = writing.catch(() => {}).then(() => writeCache(file, vectors)));
  return {
    embedQuery: (text) => embeddings.embedQuery(text),
    async flush() {
      if (unwritten === 0) return writing.catch(() => {});
      unwritten = 0;
      await save(cache);
    },
    async embedDocuments(texts) {
      cache = await readCache(file);
      const missing = [...new Set(texts.filter((t) => !(keyFor(model, t) in cache)))];
      log(`embedded ${missing.length} new chunks, ${new Set(texts).size - missing.length} from the cache`);
      unwritten = 0;
      for (let i = 0; i < missing.length; i += batchSize) {
        const batch = missing.slice(i, i + batchSize);
        let vectors;
        try {
          vectors = await embeddings.embedDocuments(batch);
        } catch (err) {
          if (unwritten > 0) {
            unwritten = 0;
            await save(cache);
          }
          throw err;
        }
        batch.forEach((t, j) => (cache[keyFor(model, t)] = vectors[j]));
        unwritten += 1;
        if (unwritten === writeEvery) {
          await save(cache);
          unwritten = 0;
        }
      }
      // Keep only what this call asked for, so edited or deleted notes do not
      // leave old vectors in the file forever.
      const kept = Object.fromEntries(texts.map((t) => [keyFor(model, t), cache[keyFor(model, t)]]));
      // Nothing is left to flush: cache still holds the dropped vectors, and a
      // flush must not write them back over this file.
      unwritten = 0;
      await save(kept);
      return texts.map((t) => kept[keyFor(model, t)]);
    },
  };
}
