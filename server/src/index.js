import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = fileURLToPath(new URL("../../", import.meta.url));
dotenv.config({ path: path.join(root, ".env") });

const { createApp } = await import("./app.js");
const { streamModel } = await import("./llm.js");
const { loadKnowledge } = await import("./knowledge.js");
const { OpenAIEmbeddings } = await import("langchain/embeddings/openai");

let knowledge = null;
if (process.env.NOTES_DIR) {
  try {
    knowledge = await loadKnowledge(
      path.resolve(root, process.env.NOTES_DIR),
      new OpenAIEmbeddings()
    );
    console.log(`indexed ${knowledge.noteCount} notes`);
  } catch (err) {
    console.error("notes unavailable:", err.name, err.response?.status ?? "");
  }
}

const port = process.env.PORT || 3001;
createApp({ stream: streamModel, search: knowledge?.search }).listen(port, () => {
  console.log(`server listening on ${port}`);
});
