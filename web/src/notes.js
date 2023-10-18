// What the header says about the notes. info is the answer of GET /api/notes,
// or null while it is unknown. A state of "unknown" is a request that failed.
export function describeNotes(info) {
  if (!info || info.state === "unknown") return null;
  const state = info.state ?? (info.noteCount > 0 ? "ready" : "off");
  if (state === "indexing") return "Indexing notes. You can chat now, replies come without them until it is done.";
  if (state === "failed") return "The notes could not be loaded. Replies come from the model alone.";
  if (info.noteCount > 0) return `${info.noteCount} ${info.noteCount === 1 ? "note" : "notes"} loaded`;
  return state === "off"
    ? "No notes loaded. Replies come from the model alone."
    : "No notes loaded. Check that the folder holds markdown files.";
}

export const isIndexing = (info) => info?.state === "indexing";

export function emptyThreadText(info) {
  if (info?.state === "indexing") return "Ask anything. Your notes will be used once they are indexed.";
  if (info?.noteCount > 0) return "Ask a question about your notes. Replies name the notes they used.";
  return "Ask anything. Set NOTES_DIR on the server to chat over your markdown notes.";
}
