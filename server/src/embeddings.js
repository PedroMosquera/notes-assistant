import { OpenAIEmbeddings } from "@langchain/openai";

export const EMBEDDING_MODEL = "text-embedding-3-small";

export function openAIEmbeddings({ model, searchTimeoutMs, configuration }) {
  const documents = new OpenAIEmbeddings({ modelName: model, maxRetries: 2, timeout: 30_000, configuration });
  const queries = new OpenAIEmbeddings({ modelName: model, maxRetries: 0, timeout: searchTimeoutMs, configuration });
  return {
    embedDocuments: (texts) => documents.embedDocuments(texts),
    embedQuery: (text) => queries.embedQuery(text),
  };
}
