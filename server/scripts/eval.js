import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { evaluate, formatReport } from "../src/evaluation.js";
import { loadKnowledge } from "../src/knowledge.js";
import { WordEmbeddings } from "../test/helpers/word-embeddings.js";

const notesDir = fileURLToPath(new URL("../../sample-notes", import.meta.url));
const questions = JSON.parse(await readFile(new URL("../eval/questions.json", import.meta.url), "utf8"));
const knowledge = await loadKnowledge(notesDir, new WordEmbeddings());
console.log(`Retrieval over sample-notes (${knowledge.noteCount} notes, ${knowledge.chunkCount} chunks) with the hashed word embeddings, a stand-in for the real ones`);
console.log(formatReport(await evaluate(knowledge.search, questions)));
