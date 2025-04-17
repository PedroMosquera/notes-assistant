import { MemoryVectorStore } from "langchain/vectorstores/memory";
import { chunkNotes } from "./chunks.js";
import { lexicalScore, nearDuplicate, queryTerms } from "./rerank.js";

export async function buildIndex(notes, embeddings) {
  const docs = await chunkNotes(notes);
  // The heading path is embedded with the chunk so a question about a section
  // matches text that never repeats the section's name.
  const texts = docs.map((d) => (d.metadata.heading ? `${d.metadata.heading}\n${d.pageContent}` : d.pageContent));
  const store = new MemoryVectorStore(embeddings);
  await store.addVectors(await embeddings.embedDocuments(texts), docs);
  return store;
}

export const chunkCount = (index) => index.memoryVectors.length;

const LEXICAL_WEIGHT = 0.1;
const MIN_CANDIDATES = 20;
const MAX_PER_NOTE = 3;

// Returns up to k chunks as [{ source, text, heading }], best first, stopping
// before the note text passes maxChars. The best chunk is always kept, so a
// long one cannot leave the model with nothing. A chunk whose text was already
// returned, or nearly (a copied note), is left out, and one note gives at most three
// chunks (read_note is for the rest). The closest chunks by embedding are
// reordered by adding a small bonus for the question's own words, so an exact
// name or code outranks a vaguely similar chunk, but words alone never beat a
// clearly closer one.
export const MAX_EXCERPTS = 6;

export async function retrieve(index, query, k = MAX_EXCERPTS, maxChars = 4000) {
  const terms = queryTerms(query);
  const found = await index.similaritySearchWithScore(query, Math.max(k * 3, MIN_CANDIDATES));
  const docs = found
    .map(([d, cosine]) => ({ d, score: cosine + LEXICAL_WEIGHT * lexicalScore(terms, `${d.metadata.heading ?? ""}\n${d.pageContent}`) }))
    .sort((a, b) => b.score - a.score)
    .map(({ d }) => d);
  const chunks = [];
  let used = 0;
  const perNote = new Map();
  for (const d of docs) {
    if (chunks.length === k) break;
    if (chunks.some((c) => c.text === d.pageContent || nearDuplicate(c.text, d.pageContent)) || (perNote.get(d.metadata.source) ?? 0) >= MAX_PER_NOTE) continue;
    perNote.set(d.metadata.source, (perNote.get(d.metadata.source) ?? 0) + 1);
    used += d.pageContent.length;
    if (chunks.length > 0 && used > maxChars) break;
    chunks.push({ source: d.metadata.source, text: d.pageContent, heading: d.metadata.heading });
  }
  return chunks;
}
