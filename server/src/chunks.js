import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

// The markdown separators try to cut at headings before paragraphs, so a
// heading does not end up alone at the end of the previous chunk.
const splitter = RecursiveCharacterTextSplitter.fromLanguage("markdown", {
  chunkSize: 800,
  chunkOverlap: 100,
});

// Headings with their offset in the text, skipping fenced code where a line
// starting with # is a comment.
function findHeadings(text) {
  const headings = [];
  let fenced = false;
  let offset = 0;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const match = !fenced && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (match) headings.push({ offset, level: match[1].length, title: match[2] });
    offset += line.length + 1;
  }
  return headings;
}

function headingPathAt(headings, offset) {
  const path = [];
  for (const h of headings) {
    if (h.offset > offset) break;
    path.length = Math.min(path.length, h.level - 1);
    path[h.level - 1] = h.title;
  }
  return path.filter(Boolean).join(" > ");
}

// Turns [{ source, text }] notes into langchain Documents whose metadata keeps
// the note they came from and, when there is one, the heading path of the
// chunk's first line.
export async function chunkNotes(notes) {
  const docs = [];
  for (const { source, text } of notes) {
    const headings = findHeadings(text);
    let from = 0;
    for (const doc of await splitter.createDocuments([text], [{ source }])) {
      const at = text.indexOf(doc.pageContent, from);
      if (at !== -1) from = at + 1;
      const heading = at === -1 ? "" : headingPathAt(headings, at);
      if (heading) doc.metadata.heading = heading;
      docs.push(doc);
    }
  }
  return docs;
}
