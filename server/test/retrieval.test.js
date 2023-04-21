import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIndex } from "../src/retrieval.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

test("embeds every chunk of every note in one batch", async () => {
  const embeddings = new WordEmbeddings();
  const index = await buildIndex(
    [
      { source: "a.md", text: "alpha" },
      { source: "b.md", text: "beta" },
    ],
    embeddings
  );
  assert.deepEqual(embeddings.calls, [2]);
  assert.equal(index.memoryVectors.length, 2);
});
