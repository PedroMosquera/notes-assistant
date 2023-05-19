import { MemoryVectorStore } from "langchain/vectorstores/memory";
import { chunkNotes } from "./chunks.js";

export async function buildIndex(notes, embeddings) {
  const docs = await chunkNotes(notes);
  return MemoryVectorStore.fromDocuments(docs, embeddings);
}

export const chunkCount = (index) => index.memoryVectors.length;

// Returns the k chunks closest to the query as [{ source, text }].
export async function retrieve(index, query, k = 4) {
  const docs = await index.similaritySearch(query, k);
  return docs.map((d) => ({ source: d.metadata.source, text: d.pageContent }));
}
