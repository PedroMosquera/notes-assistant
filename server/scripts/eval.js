// Scores retrieval over the sample notes with the questions in eval/questions.json.
// It uses the hashed word embeddings of the tests, so it needs no key and costs
// nothing, and it measures that stand-in, not text-embedding-3-small.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { evaluate, formatReport } from "../src/evaluation.js";
import { loadKnowledge } from "../src/knowledge.js";
import { WordEmbeddings } from "../test/helpers/word-embeddings.js";

const K = 6;
const notesDir = fileURLToPath(new URL("../../sample-notes", import.meta.url));
const questions = JSON.parse(await readFile(new URL("../eval/questions.json", import.meta.url), "utf8"));
const knowledge = await loadKnowledge(notesDir, new WordEmbeddings());
console.log(`Retrieval over sample-notes (${knowledge.noteCount} notes, ${knowledge.chunkCount} chunks) with the hashed word embeddings, a stand-in for the real ones`);
console.log(formatReport(await evaluate(knowledge.search, questions, K)));
