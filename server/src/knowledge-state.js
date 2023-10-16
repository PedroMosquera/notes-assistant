// Indexing calls the embeddings API, which can take a while, so the server
// starts listening first and the notes become available when the load ends.
// state is "indexing", "ready" or "failed" ("off" when no notes folder is set).
export function indexInBackground(load) {
  const notes = { state: "indexing", knowledge: null };
  notes.settled = (async () => load())().then(
    (knowledge) => {
      notes.knowledge = knowledge;
      notes.state = "ready";
    },
    (err) => {
      notes.state = "failed";
      console.error("notes unavailable:", err.name, err.code ?? err.response?.status ?? "");
    }
  );
  return notes;
}

export const readyNotes = (knowledge) => ({ state: knowledge ? "ready" : "off", knowledge: knowledge ?? null });
