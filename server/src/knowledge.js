import { loadNotes } from "./notes.js";
import { buildIndex, chunkCount, retrieve } from "./retrieval.js";

// Reads the notes under dir, indexes them once, and returns a search function.
export async function loadKnowledge(dir, embeddings) {
  const notes = await loadNotes(dir);
  const index = await buildIndex(notes, embeddings);
  const bySource = new Map(notes.map((n) => [n.source, n.text]));
  return {
    // Only exact indexed paths resolve, so a model-supplied name can never
    // reach a file that is not one of the loaded notes.
    readNote: (source) => bySource.get(source),
    noteCount: notes.length,
    chunkCount: chunkCount(index),
    search: (query, k) => retrieve(index, query, k),
  };
}
