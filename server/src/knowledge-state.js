// Other errors can come from the embeddings provider, whose message may quote
// the key, so only their name and code are logged.
const REASONS = {
  ENOENT: "the notes folder does not exist",
  ENOTDIR: "the notes folder is not a folder",
  EACCES: "the notes folder cannot be read",
};

// Indexing calls the embeddings API, which can take a while, so the server
// starts listening first and the notes become available when the load ends.
// state is "indexing", "ready" or "failed" ("off" when no notes folder is set).
export function indexInBackground(load, { now = Date.now, log = console.log } = {}) {
  const notes = { state: "indexing", knowledge: null };
  const started = now();
  notes.settled = (async () => load())().then(
    (knowledge) => {
      notes.knowledge = knowledge;
      notes.state = "ready";
      log(`notes ready after ${((now() - started) / 1000).toFixed(1)} s`);
    },
    (err) => {
      notes.state = "failed";
      const reason = err?.code === "NOTES_TOO_LARGE" ? err.message : REASONS[err?.code];
      console.error("notes unavailable:", reason ?? `${err?.name} ${err?.code ?? err?.status ?? ""}`);
    }
  );
  return notes;
}

export const readyNotes = (knowledge) => ({ state: knowledge ? "ready" : "off", knowledge: knowledge ?? null });
