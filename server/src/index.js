import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = fileURLToPath(new URL("../../", import.meta.url));
dotenv.config({ path: path.join(root, ".env") });

const { createApp } = await import("./app.js");
const { streamModel } = await import("./llm.js");
const { reloadKnowledge } = await import("./knowledge.js");
const { EMBEDDING_MODEL, openAIEmbeddings } = await import("./embeddings.js");
const { indexInBackground, readyNotes } = await import("./knowledge-state.js");
const { createHttpServer, listenLocal } = await import("./http-server.js");
const { shutdownOnSignal } = await import("./shutdown.js");
const { cachedEmbeddings } = await import("./embedding-cache.js");
const { configProblems, listenFailure, setupLines } = await import("./startup.js");

const SEARCH_TIMEOUT_MS = 15_000;

const problems = configProblems(process.env);
if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
for (const line of setupLines(process.env)) console.log(line);

let embeddings = null;
const notesDir = process.env.NOTES_DIR && path.resolve(root, process.env.NOTES_DIR);
// Without a key this throws, which fails the notes and not the server.
const getEmbeddings = async () => {
  if (!embeddings) {
    const cacheDir = path.join(root, ".cache");
    await fs.mkdir(cacheDir, { recursive: true });
    embeddings = cachedEmbeddings(
      openAIEmbeddings({ model: EMBEDDING_MODEL, searchTimeoutMs: SEARCH_TIMEOUT_MS }),
      path.join(cacheDir, "embeddings.json"),
      EMBEDDING_MODEL,
      { log: console.log }
    );
  }
  return embeddings;
};
const reload = notesDir ? async (previous) => reloadKnowledge(notesDir, await getEmbeddings(), previous) : undefined;
const notes = reload
  ? indexInBackground(async () => {
      const { knowledge } = await reload(null);
      console.log(`indexed ${knowledge.noteCount} notes in ${knowledge.chunkCount} chunks`);
      return knowledge;
    })
  : readyNotes(null);

const port = Number(process.env.PORT?.trim() || 3001);
const app = createApp({ stream: streamModel, notes, reload, log: console.log, searchTimeoutMs: SEARCH_TIMEOUT_MS });
const server = await listenLocal(createHttpServer(app), port).catch((err) => {
  const reason = listenFailure(err, port);
  if (!reason) throw err;
  console.error(reason);
  process.exit(1);
});
console.log(`server listening on http://127.0.0.1:${port}`);
// Embeddings paid for while indexing would otherwise be lost on Ctrl+C.
shutdownOnSignal(server, { beforeExit: () => embeddings?.flush() });
