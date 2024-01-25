import { OpenAIEmbeddings } from "@langchain/openai";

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
