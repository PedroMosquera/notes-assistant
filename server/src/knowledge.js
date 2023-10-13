import { escapeAttribute } from "./prompt.js";
import { loadNotes } from "./notes.js";
import { buildIndex, chunkCount, retrieve } from "./retrieval.js";

// Reads the notes under dir, indexes them once, and returns a search function.
export async function loadKnowledge(dir, embeddings) {
  const notes = await loadNotes(dir);
  const index = await buildIndex(notes, embeddings);
  // The model only sees the escaped path, so that is the key it can ask for.
  // Two notes that look the same to it cannot be told apart, so neither can be read.
  const bySource = new Map();
  const ambiguous = new Set();
  for (const n of notes) {
    const shown = escapeAttribute(n.source);
    if (bySource.has(shown)) ambiguous.add(shown);
    bySource.set(shown, n.text);
  }
  for (const shown of ambiguous) bySource.delete(shown);
  return {
    // Only indexed paths resolve, so a model-supplied name can never reach a
    // file that is not one of the loaded notes.
    readNote: (source) => bySource.get(source),
    noteCount: notes.length,
    chunkCount: chunkCount(index),
    search: (query, k) => retrieve(index, query, k),
  };
}
