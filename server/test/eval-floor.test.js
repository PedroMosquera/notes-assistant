import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { evaluate } from "../src/evaluation.js";
import { loadKnowledge } from "../src/knowledge.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

const sampleNotes = fileURLToPath(new URL("../../sample-notes", import.meta.url));
const questions = JSON.parse(await readFile(new URL("../eval/questions.json", import.meta.url), "utf8"));

// The floors sit a little under what npm run eval gives today (hit@1 0.90,
// hit@3 0.97, MRR 0.94 on 40 questions). A change to chunking, reranking or
// the duplicate rules that costs more than a question or two fails here.
// Raise them when retrieval gets better.
test("retrieval over the sample notes stays above its measured floor", async () => {
  const knowledge = await loadKnowledge(sampleNotes, new WordEmbeddings());
  const { hitAt, mrr, results } = await evaluate(knowledge.search, questions, 6);
  const missed = results.filter((r) => r.rank !== 1).map((r) => `${r.rank ?? "miss"} ${r.question}`).join("\n");
  assert.ok(hitAt[1] >= 0.85, `hit@1 ${hitAt[1]}\n${missed}`);
  assert.ok(hitAt[3] >= 0.95, `hit@3 ${hitAt[3]}\n${missed}`);
  assert.equal(hitAt[6], 1, missed);
  assert.ok(mrr >= 0.9, `MRR ${mrr}\n${missed}`);
});
