// Indexing calls the embeddings API, which can take a while, so the server
// starts listening first and the notes become available when the load ends.
// state is "indexing", "ready" or "failed" ("off" when no notes folder is set).
// Other errors can come from the embeddings provider, whose message may quote
// the key, so only their name and code are logged.
const REASONS = {
  ENOENT: "the notes folder does not exist",
  ENOTDIR: "the notes folder is not a folder",
  EACCES: "the notes folder cannot be read",
  NOTES_TOO_LARGE: "the notes folder is too large to index (over 1000 notes or 2 million characters)",
};

export function indexInBackground(load) {
  const notes = { state: "indexing", knowledge: null };
  notes.settled = (async () => load())().then(
    (knowledge) => {
      notes.knowledge = knowledge;
      notes.state = "ready";
    },
    (err) => {
      notes.state = "failed";
      console.error("notes unavailable:", REASONS[err?.code] ?? `${err?.name} ${err?.code ?? err?.status ?? ""}`);
    }
  );
  return notes;
}

export const readyNotes = (knowledge) => ({ state: knowledge ? "ready" : "off", knowledge: knowledge ?? null });
