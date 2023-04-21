import { MemoryVectorStore } from "langchain/vectorstores/memory";
import { chunkNotes } from "./chunks.js";

export async function buildIndex(notes, embeddings) {
  const docs = await chunkNotes(notes);
  return MemoryVectorStore.fromDocuments(docs, embeddings);
}
