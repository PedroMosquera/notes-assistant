import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { evaluate } from "../src/evaluation.js";
import { loadKnowledge } from "../src/knowledge.js";
import { MAX_EXCERPTS } from "../src/retrieval.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

const sampleNotes = fileURLToPath(new URL("../../sample-notes", import.meta.url));
const questions = JSON.parse(await readFile(new URL("../eval/questions.json", import.meta.url), "utf8"));

test("retrieval stays above its floor at the excerpt count of a chat", async () => {
  const knowledge = await loadKnowledge(sampleNotes, new WordEmbeddings());
  const { hitAt, mrr, results } = await evaluate(knowledge.search, questions);
  const missed = results.filter((r) => r.rank !== 1).map((r) => `${r.rank ?? "miss"} ${r.question}`).join("\n");
  assert.ok(hitAt[1] >= 0.85, `hit@1 ${hitAt[1]}\n${missed}`);
  assert.ok(hitAt[3] >= 0.95, `hit@3 ${hitAt[3]}\n${missed}`);
  assert.equal(hitAt[MAX_EXCERPTS], 1, `hit@${MAX_EXCERPTS}\n${missed}`);
  assert.ok(mrr >= 0.9, `MRR ${mrr}\n${missed}`);
});
