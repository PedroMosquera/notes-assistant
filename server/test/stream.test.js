import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { streamModel } from "../src/llm.js";

process.env.OPENAI_API_KEY = "test-key";

// Stands in for the OpenAI chat completions endpoint. It replies in server-sent
// events with tokens derived from the last message, so a test can tell whose
// tokens reached which caller.
async function withFakeOpenAI(behaviour, fn) {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => behaviour(JSON.parse(body), res));
  });
  await new Promise((r) => server.listen(0, r));
  const configuration = { basePath: `http://localhost:${server.address().port}/v1` };
  try {
    await fn(configuration);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
}

const sse = (res, deltas) => {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const d of deltas) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: d } }] })}\n\n`);
};

test("delivers each request's tokens only to its own caller", async () => {
  await withFakeOpenAI(
    async (body, res) => {
      const last = body.messages.at(-1).content;
      assert.equal(body.stream, true);
      await new Promise((r) => setTimeout(r, last === "slow" ? 60 : 5));
      sse(res, [`${last}-1`, `${last}-2`]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      const run = async (text) => {
        const tokens = [];
        await streamModel([{ role: "user", content: text }], (t) => tokens.push(t), { configuration });
        return tokens;
      };
      const [slow, fast] = await Promise.all([run("slow"), run("fast")]);
      assert.deepEqual(slow, ["slow-1", "slow-2"]);
      assert.deepEqual(fast, ["fast-1", "fast-2"]);
    }
  );
});

test("rejects promptly when the provider refuses the request", { timeout: 5000 }, async () => {
  await withFakeOpenAI(
    (_body, res) => {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Incorrect API key provided: sk-secret-123" } }));
    },
    async (configuration) => {
      await assert.rejects(
        streamModel([{ role: "user", content: "hi" }], () => {}, { configuration })
      );
    }
  );
});

test("sends the server's system message first, then the history in order", async () => {
  let sent;
  await withFakeOpenAI(
    (body, res) => {
      sent = body.messages.map((m) => [m.role, m.content]);
      sse(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel(
        [
          { role: "user", content: "2 + 2?" },
          { role: "assistant", content: "four" },
          { role: "user", content: "and 3 + 3?" },
        ],
        () => {},
        { configuration }
      );
    }
  );
  assert.deepEqual(sent, [
    ["system", "You are a helpful assistant. Answer briefly."],
    ["user", "2 + 2?"],
    ["assistant", "four"],
    ["user", "and 3 + 3?"],
  ]);
});

test("puts the retrieved notes in the system message, not in a user message", async () => {
  let sent;
  await withFakeOpenAI(
    (body, res) => {
      sent = body.messages.map((m) => [m.role, m.content]);
      sse(res, ["ok"]);
      res.end("data: [DONE]\n\n");
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "when do we fly?" }], () => {}, {
        notes: [{ source: "lisbon-trip.md", text: "Flights: out on Friday 12 May." }],
        configuration,
      });
    }
  );
  assert.equal(sent.length, 2);
  assert.equal(sent[0][0], "system");
  assert.match(sent[0][1], /<note source="lisbon-trip.md">\nFlights: out on Friday 12 May\.\n<\/note>/);
  assert.deepEqual(sent[1], ["user", "when do we fly?"]);
});
