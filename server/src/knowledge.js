import { loadNotes } from "./notes.js";
import { buildIndex, retrieve } from "./retrieval.js";

// Reads the notes under dir, indexes them once, and returns a search function.
export async function loadKnowledge(dir, embeddings) {
  const notes = await loadNotes(dir);
  const index = await buildIndex(notes, embeddings);
  return {
    noteCount: notes.length,
    search: (query, k) => retrieve(index, query, k),
  };
}
