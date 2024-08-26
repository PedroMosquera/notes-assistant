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
// batches and the file is written after each one, so a provider that fails
// part way through a large folder does not cost the batches already paid for.
export function cachedEmbeddings(embeddings, file, model, { log = () => {}, batchSize = 100 } = {}) {
  return {
    embedQuery: (text) => embeddings.embedQuery(text),
    async embedDocuments(texts) {
      const cache = await readCache(file);
      const missing = [...new Set(texts.filter((t) => !(keyFor(model, t) in cache)))];
      log(`embedded ${missing.length} new chunks, ${new Set(texts).size - missing.length} from the cache`);
      for (let i = 0; i < missing.length; i += batchSize) {
        const batch = missing.slice(i, i + batchSize);
        const vectors = await embeddings.embedDocuments(batch);
        batch.forEach((t, j) => (cache[keyFor(model, t)] = vectors[j]));
        await writeCache(file, cache);
      }
      // Keep only what this call asked for, so edited or deleted notes do not
      // leave old vectors in the file forever.
      const kept = Object.fromEntries(texts.map((t) => [keyFor(model, t), cache[keyFor(model, t)]]));
      await writeCache(file, kept);
      return texts.map((t) => kept[keyFor(model, t)]);
    },
  };
}
