// What the header says about the notes. info is the answer of GET /api/notes,
// or null while it is unknown.
export function describeNotes(info) {
  if (!info) return null;
  const state = info.state ?? (info.noteCount > 0 ? "ready" : "off");
  if (state === "indexing") return "Indexing notes. You can chat now, replies come without them until it is done.";
  if (state === "failed") return "The notes could not be loaded. Replies come from the model alone. Check NOTES_DIR and the server log, then restart the server.";
  if (info.noteCount > 0) return `${info.noteCount} ${info.noteCount === 1 ? "note" : "notes"} loaded`;
  return state === "off"
    ? "No notes loaded. Replies come from the model alone."
    : "No notes loaded. Check that the folder holds markdown files.";
}

const POLL_MS = 1500;
const MAX_POLL_MS = 30_000;

// Milliseconds until the next GET /api/notes, or null when the answer will not
// change. failures counts the requests that failed in a row, for example while
// the server is still starting or restarting.
export function nextPollDelay(info, failures) {
  if (failures > 0) return Math.min(POLL_MS * 2 ** (failures - 1), MAX_POLL_MS);
  if (info === null) return 0;
  return info.state === "indexing" ? POLL_MS : null;
}

export function emptyThreadText(info) {
  if (info?.state === "indexing") return "Ask anything. Your notes will be used once they are indexed.";
  if (info?.noteCount > 0) return "Ask a question about your notes. Replies name the notes they used.";
  return "Ask anything. Set NOTES_DIR on the server to chat over your markdown notes.";
}
