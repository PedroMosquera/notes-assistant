import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { loadKnowledge } from "../src/knowledge.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

const sampleNotes = fileURLToPath(new URL("../../sample-notes", import.meta.url));

test("finds the right sample note for each question", async () => {
  const knowledge = await loadKnowledge(sampleNotes, new WordEmbeddings());
  assert.equal(knowledge.noteCount, 5);
  assert.ok(knowledge.chunkCount >= 5);
  const cases = [
    ["When do we fly to Lisbon and which tram should we take?", "lisbon-trip.md"],
    ["How often does the NAS back up the laptops?", "home-network.md"],
    ["How long do I bake the sourdough loaf in the Dutch oven?", "sourdough.md"],
    ["Which beds get the beans?", "projects/garden.md"],
    ["What am I reading next?", "reading.md"],
  ];
  for (const [question, source] of cases) {
    const [best] = await knowledge.search(question, 1);
    assert.equal(best.source, source, question);
  }
});
