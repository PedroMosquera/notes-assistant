import { OpenAIEmbeddings } from "@langchain/openai";

// Vectors from different models cannot be compared. The cache key includes the
// model, so a change here embeds every note again once.
export const EMBEDDING_MODEL = "text-embedding-3-small";

// Indexing can wait for a retry. A question cannot: the chat gives up on the
// search after searchTimeoutMs, and langchain offers no way to cancel the
// request, so it must end by itself within that time and not be sent again.
export function openAIEmbeddings({ model, searchTimeoutMs, configuration }) {
  const documents = new OpenAIEmbeddings({ modelName: model, maxRetries: 2, timeout: 30_000, configuration });
  const queries = new OpenAIEmbeddings({ modelName: model, maxRetries: 0, timeout: searchTimeoutMs, configuration });
  return {
    embedDocuments: (texts) => documents.embedDocuments(texts),
    embedQuery: (text) => queries.embedQuery(text),
  };
}
