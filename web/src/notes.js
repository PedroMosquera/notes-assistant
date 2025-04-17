// What the header says about the notes. info is the answer of GET /api/notes,
// or null while it is unknown.
const count = (n) => `${n} ${n === 1 ? "note" : "notes"}`;

export function describeNotes(info) {
  if (!info) return null;
  const state = info.state ?? (info.noteCount > 0 ? "ready" : "off");
  if (state === "indexing") return "Indexing notes. You can chat now, replies come without them until it is done.";
  if (state === "failed" && info.refreshing) return "Reading the notes folder again.";
  if (state === "failed") return "The notes could not be loaded. Replies come from the model alone. Check the server log, fix the folder and use Read notes again. A changed NOTES_DIR needs a server restart.";
  if (info.refreshing) return info.noteCount > 0 ? `${count(info.noteCount)} loaded. Reading the folder again.` : "Reading the notes folder again.";
  if (info.noteCount > 0) return `${count(info.noteCount)} loaded`;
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
  return info.state === "indexing" || info.refreshing ? POLL_MS : null;
}

export function emptyThreadText(info) {
  if (info?.state === "indexing") return "Ask anything. Your notes will be used once they are indexed.";
  if (info?.noteCount > 0) return "Ask a question about your notes. Replies name the notes they used.";
  return "Ask anything. Set NOTES_DIR on the server to chat over your markdown notes.";
}

export const canReindex = (info) => (info?.state === "ready" || info?.state === "failed") && !info.refreshing;

// What the server's list of changes comes to, in words: "2 notes added, 1 changed".
export function describeReindex({ added, changed, removed }) {
  const parts = [
    [added.length, "added"],
    [changed.length, "changed"],
    [removed.length, "removed"],
  ].filter(([n]) => n > 0);
  if (parts.length === 0) return "No notes changed.";
  const [[first, word], ...rest] = parts;
  return `${count(first)} ${word}${rest.map(([n, w]) => `, ${n} ${w}`).join("")}.`;
}

// setup is the answer of GET /api/setup, or null while it is unknown.
export const keyNotice = (setup) =>
  setup?.key === false ? "The server has no OpenAI key, so replies will fail. Put OPENAI_API_KEY in the .env file in the repository root and restart the server." : null;

// failures counts the GET /api/notes requests that failed in a row.
export const unreachableNotice = (failures) =>
  failures >= 2 ? "The server does not answer. Start it with npm start, or npm run dev:server next to npm run dev:web. This page finds it once it runs." : null;

// Milliseconds until GET /api/setup is asked again, or null for never.
export const nextSetupCheck = (setup) => (setup?.key === false ? 5000 : null);

// reindex is the page's { busy, text } for Read notes again.
export function headerStatus({ info, failures, reindex, setup }) {
  const unreachable = unreachableNotice(failures);
  if (unreachable) return unreachable;
  const notes = reindex.busy ? "Reading the notes folder again." : [describeNotes(info), reindex.text];
  return [notes, keyNotice(setup)].flat().filter(Boolean).join(" ");
}
