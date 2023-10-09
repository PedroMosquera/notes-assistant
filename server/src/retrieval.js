import { MemoryVectorStore } from "langchain/vectorstores/memory";
import { chunkNotes } from "./chunks.js";

export async function buildIndex(notes, embeddings) {
  const docs = await chunkNotes(notes);
  return MemoryVectorStore.fromDocuments(docs, embeddings);
}

export const chunkCount = (index) => index.memoryVectors.length;

// Returns up to k chunks closest to the query as [{ source, text, heading }], best
// first, stopping before the note text passes maxChars. The best chunk is
// always kept, so a long one cannot leave the model with nothing.
export async function retrieve(index, query, k = 6, maxChars = 4000) {
  const docs = await index.similaritySearch(query, k);
  const chunks = [];
  let used = 0;
  for (const d of docs) {
    used += d.pageContent.length;
    if (chunks.length > 0 && used > maxChars) break;
    chunks.push({ source: d.metadata.source, text: d.pageContent, heading: d.metadata.heading });
  }
  return chunks;
}
