import { test } from "node:test";
import assert from "node:assert/strict";
import { EMBEDDING_MODEL, openAIEmbeddings } from "../src/embeddings.js";
import { withFakeOpenAI } from "./helpers/fake-openai.js";

process.env.OPENAI_API_KEY = "test-key";

test("a question is embedded with one request, never retried", { timeout: 10_000 }, async () => {
  let requests = 0;
  await withFakeOpenAI(
    (_body, res) => {
      requests += 1;
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "down" } }));
    },
    async (configuration) => {
      const embeddings = openAIEmbeddings({ model: "text-embedding-ada-002", searchTimeoutMs: 1000, configuration });
      await assert.rejects(embeddings.embedQuery("where is the router?"));
    }
  );
  assert.equal(requests, 1);
});

test("a question whose embedding does not arrive is given up within the search time", { timeout: 10_000 }, async () => {
  await withFakeOpenAI(
    () => {},
    async (configuration) => {
      const embeddings = openAIEmbeddings({ model: "text-embedding-ada-002", searchTimeoutMs: 300, configuration });
      const started = Date.now();
      await assert.rejects(embeddings.embedQuery("where is the router?"));
      assert.ok(Date.now() - started < 2000, `took ${Date.now() - started} ms`);
    }
  );
});

test("embeds notes and questions with text-embedding-3-small", async () => {
  const models = [];
  await withFakeOpenAI(
    (body, res) => {
      models.push(body.model);
      res.writeHead(200, { "Content-Type": "application/json" });
      const data = [body.input].flat().map((_, index) => ({ object: "embedding", index, embedding: [0.6, 0.8] }));
      res.end(JSON.stringify({ object: "list", data, model: body.model, usage: { prompt_tokens: 1, total_tokens: 1 } }));
    },
    async (configuration) => {
      const embeddings = openAIEmbeddings({ model: EMBEDDING_MODEL, searchTimeoutMs: 1000, configuration });
      await embeddings.embedDocuments(["a note"]);
      await embeddings.embedQuery("a question");
    }
  );
  assert.deepEqual(models, ["text-embedding-3-small", "text-embedding-3-small"]);
});

test("notes are embedded again after a failed request, since indexing can wait", { timeout: 10_000 }, async () => {
  let requests = 0;
  await withFakeOpenAI(
    (body, res) => {
      requests += 1;
      if (requests === 1) {
        res.writeHead(500, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: { message: "down" } }));
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      const data = body.input.map((_, index) => ({ object: "embedding", index, embedding: [1, 0] }));
      res.end(JSON.stringify({ object: "list", data, model: body.model, usage: { prompt_tokens: 1, total_tokens: 1 } }));
    },
    async (configuration) => {
      const embeddings = openAIEmbeddings({ model: EMBEDDING_MODEL, searchTimeoutMs: 1000, configuration });
      assert.deepEqual(await embeddings.embedDocuments(["a note"]), [[1, 0]]);
    }
  );
  assert.equal(requests, 2);
});
