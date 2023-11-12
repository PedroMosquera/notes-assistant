import { MemoryVectorStore } from "langchain/vectorstores/memory";
import { chunkNotes } from "./chunks.js";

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

// Returns up to k chunks closest to the query as [{ source, text, heading }], best
// first, stopping before the note text passes maxChars. The best chunk is
// always kept, so a long one cannot leave the model with nothing. A chunk whose
// text was already returned (a copied note) is left out.
export async function retrieve(index, query, k = 6, maxChars = 4000) {
  const docs = await index.similaritySearch(query, k);
  const chunks = [];
  let used = 0;
  const seen = new Set();
  for (const d of docs) {
    if (seen.has(d.pageContent)) continue;
    seen.add(d.pageContent);
    used += d.pageContent.length;
    if (chunks.length > 0 && used > maxChars) break;
    chunks.push({ source: d.metadata.source, text: d.pageContent, heading: d.metadata.heading });
  }
  return chunks;
}
