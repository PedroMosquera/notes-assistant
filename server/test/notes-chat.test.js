import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../src/app.js";
import { loadKnowledge } from "../src/knowledge.js";
import { streamModel } from "../src/llm.js";
import { sse, withFakeOpenAI } from "./helpers/fake-openai.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

process.env.OPENAI_API_KEY = "test-key";

const sampleNotes = fileURLToPath(new URL("../../sample-notes", import.meta.url));

// Real app, real retrieval and the real streamModel, with only the embeddings
// and the OpenAI endpoint replaced. Returns what the model was sent and what
// the browser would receive.
async function ask(notesDir, question) {
  const knowledge = await loadKnowledge(notesDir, new WordEmbeddings());
  let sentToModel;
  let events;
  await withFakeOpenAI(
    (body, res) => {
      sentToModel = body.messages;
      sse(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      const app = createApp({
        stream: (messages, onToken, options) =>
          streamModel(messages, onToken, { ...options, configuration }),
        knowledge,
      });
      const server = app.listen(0);
      try {
        const res = await fetch(`http://localhost:${server.address().port}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: [{ role: "user", content: question }] }),
        });
        events = (await res.text())
          .split("\n\n")
          .filter(Boolean)
          .map((b) => b.split("\n")[0].slice(7));
        events = { names: events, text: "" };
      } finally {
        server.close();
      }
    }
  );
  return { sentToModel, events };
}

test("a question about a note reaches the model with that note and names it as a source", async () => {
  const { sentToModel, events } = await ask(sampleNotes, "When do we fly to Lisbon?");
  assert.deepEqual(events.names, ["sources", "token", "done"]);
  assert.equal(sentToModel[0].role, "system");
  assert.match(sentToModel[0].content, /<note source="lisbon-trip\.md">/);
  assert.match(sentToModel[0].content, /Flights: out on Friday 12 May/);
  assert.deepEqual(sentToModel[1], { role: "user", content: "When do we fly to Lisbon?" });
});
