import { escapeAttribute } from "./prompt.js";
import { noteChanges, noteHashes } from "./note-changes.js";
import { loadNotes } from "./notes.js";
import { buildIndex, chunkCount, retrieve } from "./retrieval.js";

export async function loadKnowledge(dir, embeddings) {
  return buildKnowledge(await loadNotes(dir), embeddings);
}

export async function reloadKnowledge(dir, embeddings, previous) {
  const notes = await loadNotes(dir);
  const changes = noteChanges(previous?.hashes ?? new Map(), noteHashes(notes));
  if (previous && changes.added.length + changes.changed.length + changes.removed.length === 0) return { knowledge: previous, changes };
  return { knowledge: await buildKnowledge(notes, embeddings), changes };
}

async function buildKnowledge(notes, embeddings) {
  const index = await buildIndex(notes, embeddings);
  const bySource = new Map();
  const ambiguous = new Set();
  for (const n of notes) {
    const shown = escapeAttribute(n.source);
    if (bySource.has(shown)) ambiguous.add(shown);
    bySource.set(shown, n.text);
  }
  for (const shown of ambiguous) bySource.delete(shown);
  return {
    hashes: noteHashes(notes),
    readNote: (source) => bySource.get(source),
    noteCount: notes.length,
    chunkCount: chunkCount(index),
    search: (query, k) => retrieve(index, query, k),
  };
}
