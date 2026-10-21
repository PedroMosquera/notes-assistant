import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";

const keyFor = (model, text) =>
  createHash("sha256").update(`${model}\0${text}`).digest("hex");

const VERSION = 1;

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

async function writeCache(file, vectors) {
  const temp = `${file}.tmp`;
  try {
    await fs.writeFile(temp, JSON.stringify({ version: VERSION, vectors }));
    // rename, so a kill mid write leaves the old file whole
    await fs.rename(temp, file);
  } catch (err) {
    await fs.rm(temp, { force: true });
    throw err;
  }
}

export function cachedEmbeddings(embeddings, file, model, { log = () => {}, batchSize = 100, writeEvery = 10 } = {}) {
  let cache;
  let unwritten = 0;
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
      const kept = Object.fromEntries(texts.map((t) => [keyFor(model, t), cache[keyFor(model, t)]]));
      unwritten = 0;
      await save(kept);
      return texts.map((t) => kept[keyFor(model, t)]);
    },
  };
}
