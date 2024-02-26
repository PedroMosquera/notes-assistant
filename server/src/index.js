import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = fileURLToPath(new URL("../../", import.meta.url));
dotenv.config({ path: path.join(root, ".env") });

const { createApp } = await import("./app.js");
const { streamModel } = await import("./llm.js");
const { loadKnowledge } = await import("./knowledge.js");
const { EMBEDDING_MODEL, openAIEmbeddings } = await import("./embeddings.js");
const { indexInBackground, readyNotes } = await import("./knowledge-state.js");
const { createHttpServer, listenLocal } = await import("./http-server.js");
const { shutdownOnSignal } = await import("./shutdown.js");
const { cachedEmbeddings } = await import("./embedding-cache.js");
const { setupLines } = await import("./startup.js");

const SEARCH_TIMEOUT_MS = 15_000;

for (const line of setupLines(process.env)) console.log(line);

const notes = process.env.NOTES_DIR
  ? indexInBackground(async () => {
      const cacheDir = path.join(root, ".cache");
      await fs.mkdir(cacheDir, { recursive: true });
      const knowledge = await loadKnowledge(
        path.resolve(root, process.env.NOTES_DIR),
        cachedEmbeddings(
          openAIEmbeddings({ model: EMBEDDING_MODEL, searchTimeoutMs: SEARCH_TIMEOUT_MS }),
          path.join(cacheDir, "embeddings.json"),
          EMBEDDING_MODEL,
          { log: console.log }
        )
      );
      console.log(`indexed ${knowledge.noteCount} notes in ${knowledge.chunkCount} chunks`);
      return knowledge;
    })
  : readyNotes(null);

const port = process.env.PORT || 3001;
const server = await listenLocal(createHttpServer(createApp({ stream: streamModel, notes, log: console.log, searchTimeoutMs: SEARCH_TIMEOUT_MS })), port);
console.log(`server listening on http://127.0.0.1:${port}`);
shutdownOnSignal(server);
