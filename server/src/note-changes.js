import { createHash } from "node:crypto";

// A note path is a file name from the notes folder, so it can be any string,
// "__proto__" included. A Map keeps such names as data.
export function noteHashes(notes) {
  return new Map(notes.map((n) => [n.source, createHash("sha256").update(n.text).digest("hex")]));
}

// Compares two noteHashes results, each list sorted by name.
export function noteChanges(before, after) {
  const sorted = (names) => names.sort((a, b) => (a < b ? -1 : 1));
  return {
    added: sorted([...after.keys()].filter((s) => !before.has(s))),
    changed: sorted([...after].filter(([s, h]) => before.has(s) && before.get(s) !== h).map(([s]) => s)),
    removed: sorted([...before.keys()].filter((s) => !after.has(s))),
  };
}
