import { escapeAttribute } from "./prompt.js";
import { noteChanges, noteHashes } from "./note-changes.js";
import { loadNotes } from "./notes.js";
import { buildIndex, chunkCount, retrieve } from "./retrieval.js";

// Reads the notes under dir, indexes them once, and returns a search function.
export async function loadKnowledge(dir, embeddings) {
  return buildKnowledge(await loadNotes(dir), embeddings);
}

// Reads the folder again. When no note changed by content, the knowledge that
// is already loaded is returned as it is. With no previous knowledge (the
// first load failed) every note counts as added. Otherwise a new one is built, and
// an embeddings cache means only the text that changed is sent to the
// provider. Returns { knowledge, changes }.
export async function reloadKnowledge(dir, embeddings, previous) {
  const notes = await loadNotes(dir);
  const changes = noteChanges(previous?.hashes ?? new Map(), noteHashes(notes));
  if (previous && changes.added.length + changes.changed.length + changes.removed.length === 0) return { knowledge: previous, changes };
  return { knowledge: await buildKnowledge(notes, embeddings), changes };
}

async function buildKnowledge(notes, embeddings) {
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
    hashes: noteHashes(notes),
    readNote: (source) => bySource.get(source),
    noteCount: notes.length,
    chunkCount: chunkCount(index),
    search: (query, k) => retrieve(index, query, k),
  };
}
