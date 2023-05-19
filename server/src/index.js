import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = fileURLToPath(new URL("../../", import.meta.url));
dotenv.config({ path: path.join(root, ".env") });

const { createApp } = await import("./app.js");
const { streamModel } = await import("./llm.js");
const { loadKnowledge } = await import("./knowledge.js");
const { OpenAIEmbeddings } = await import("langchain/embeddings/openai");
const { cachedEmbeddings } = await import("./embedding-cache.js");

const EMBEDDING_MODEL = "text-embedding-ada-002";

let knowledge = null;
if (process.env.NOTES_DIR) {
  try {
    const cacheDir = path.join(root, ".cache");
    await fs.mkdir(cacheDir, { recursive: true });
    knowledge = await loadKnowledge(
      path.resolve(root, process.env.NOTES_DIR),
      cachedEmbeddings(
        new OpenAIEmbeddings({ modelName: EMBEDDING_MODEL }),
        path.join(cacheDir, "embeddings.json"),
        EMBEDDING_MODEL
      )
    );
    console.log(`indexed ${knowledge.noteCount} notes in ${knowledge.chunkCount} chunks`);
  } catch (err) {
    console.error("notes unavailable:", err.name, err.code ?? err.response?.status ?? "");
  }
}

const port = process.env.PORT || 3001;
createApp({ stream: streamModel, knowledge }).listen(port, () => {
  console.log(`server listening on ${port}`);
});
