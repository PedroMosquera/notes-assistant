import { escapeAttribute, escapeSection } from "./prompt.js";

// The model's citations are its own words, so only notes it was really given
// in this request (the retrieved excerpts and the notes it read in full) are
// kept, under the escaped names it was shown. A section stays only if the
// model was shown that section of that note. Returns { citations, dropped },
// dropped being how many cited notes it was never given.
export function verifyCitations(cited, { notes = [], read = [] }) {
  const sections = new Map();
  for (const n of notes) {
    const source = escapeAttribute(n.source);
    if (!sections.has(source)) sections.set(source, new Set());
    if (n.heading) sections.get(source).add(escapeSection(n.heading));
  }
  for (const source of read) if (!sections.has(source)) sections.set(source, new Set());
  const citations = [];
  const seen = new Set();
  let dropped = 0;
  for (const { source, section } of cited) {
    if (!sections.has(source)) {
      dropped += 1;
      continue;
    }
    const shown = section !== null && sections.get(source).has(section);
    const key = JSON.stringify([source, shown ? section : null]);
    if (seen.has(key)) continue;
    seen.add(key);
    citations.push(shown ? { source, section } : { source });
  }
  return { citations, dropped };
}
