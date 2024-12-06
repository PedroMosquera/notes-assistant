// Other errors can come from the embeddings provider, whose message may quote
// the key, so only their name and code are logged.
const REASONS = {
  ENOENT: "the notes folder does not exist",
  ENOTDIR: "the notes folder is not a folder",
  EACCES: "the notes folder cannot be read",
};

const describeLoadFailure = (err) =>
  (err?.code === "NOTES_TOO_LARGE" ? err.message : REASONS[err?.code]) ?? `${err?.name} ${err?.code ?? err?.status ?? ""}`;

// Indexing calls the embeddings API, which can take a while, so the server
// starts listening first and the notes become available when the load ends.
// state is "indexing", "ready" or "failed" ("off" when no notes folder is set).
export function indexInBackground(load, { now = Date.now, log = console.log } = {}) {
  const notes = { state: "indexing", knowledge: null, refreshing: false };
  const started = now();
  notes.settled = (async () => load())().then(
    (knowledge) => {
      notes.knowledge = knowledge;
      notes.state = "ready";
      log(`notes ready after ${((now() - started) / 1000).toFixed(1)} s`);
    },
    (err) => {
      notes.state = "failed";
      console.error("notes unavailable:", describeLoadFailure(err));
    }
  );
  return notes;
}

export const readyNotes = (knowledge) => ({ state: knowledge ? "ready" : "off", knowledge: knowledge ?? null, refreshing: false });

// Runs load(previous), which resolves { knowledge, changes }, and swaps the
// result in. The knowledge that was there keeps answering while it runs and
// stays if it fails. Notes that never loaded are tried again. Resolves
// { status: "done", changes }, "busy" (indexing, or already refreshing), "off"
// or "failed".
export async function refreshNotes(notes, load) {
  if (notes.state === "off") return { status: "off" };
  if (notes.state === "indexing" || notes.refreshing) return { status: "busy" };
  notes.refreshing = true;
  try {
    const { knowledge, changes } = await load(notes.knowledge);
    notes.knowledge = knowledge;
    notes.state = "ready";
    return { status: "done", changes };
  } catch (err) {
    console.error("notes refresh failed:", describeLoadFailure(err));
    return { status: "failed" };
  } finally {
    notes.refreshing = false;
  }
}
