import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIndex, retrieve } from "../src/retrieval.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

const notes = [
  { source: "bread.md", text: "Feed the sourdough starter and bake the loaf in a Dutch oven." },
  { source: "network.md", text: "The router and the NAS share a subnet. Backups run at night." },
  { source: "garden.md", text: "Plant tomatoes and basil after the last frost." },
];

test("returns the note closest to the question first", async () => {
  const index = await buildIndex(notes, new WordEmbeddings());
  const [best] = await retrieve(index, "How do I feed my sourdough starter?", 2);
  assert.equal(best.source, "bread.md");
  assert.match(best.text, /sourdough/);
});

test("returns at most k chunks", async () => {
  const index = await buildIndex(notes, new WordEmbeddings());
  assert.equal((await retrieve(index, "backups", 2)).length, 2);
  assert.equal((await retrieve(index, "backups", 1)).length, 1);
});

test("returns six chunks by default", async () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ source: `n${i}.md`, text: `trip item ${i}` }));
  const index = await buildIndex(many, new WordEmbeddings());
  assert.equal((await retrieve(index, "trip")).length, 6);
});
