import { test } from "node:test";
import assert from "node:assert/strict";
import { describeFailure } from "../src/failure.js";
import { streamModel } from "../src/llm.js";
import { withFakeOpenAI } from "./helpers/fake-openai.js";

process.env.OPENAI_API_KEY = "test-key";

const withStatus = (status) => Object.assign(new Error("Incorrect API key provided: sk-secret-123"), { status });
const withCode = (code) => Object.assign(new Error("connect failed sk-secret-123"), { code });

test("maps provider statuses and network errors to a code", () => {
  const cases = [
    [withStatus(401), "auth"],
    [withStatus(403), "auth"],
    [withStatus(429), "rate_limit"],
    [withStatus(500), "unavailable"],
    [withStatus(503), "unavailable"],
    [withStatus(400), "unknown"],
    [withStatus(404), "unknown"],
    [withCode("ERR_NETWORK"), "unavailable"],
    [withCode("ECONNREFUSED"), "unavailable"],
    [withCode("ETIMEDOUT"), "unavailable"],
    [Object.assign(new Error("Connection error."), { cause: { code: "ECONNREFUSED" } }), "unavailable"],
    [new Error("socket hang up"), "unknown"],
    [new TypeError("x is not a function"), "unknown"],
    [undefined, "unknown"],
    [null, "unknown"],
  ];
  for (const [err, code] of cases) {
    assert.equal(describeFailure(err).code, code, String(err?.status ?? err?.code ?? err?.cause?.code ?? err?.message));
  }
});

test("gives a fixed message per code and never the provider's text", () => {
  const messages = new Set();
  for (const err of [withStatus(401), withStatus(429), withStatus(503), withStatus(400)]) {
    const { error } = describeFailure(err);
    assert.ok(!error.includes("sk-secret-123"));
    assert.ok(error.length > 10);
    messages.add(error);
  }
  assert.equal(messages.size, 4);
});

test("langchain keeps the provider status and network code on the error it throws", async () => {
  const seen = {};
  for (const status of [401, 429, 503]) {
    await withFakeOpenAI(
      (_body, res) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "sk-secret-123" } }));
      },
      async (configuration) => {
        await streamModel([{ role: "user", content: "hi" }], () => {}, { configuration }).catch((err) => {
          seen[status] = describeFailure(err).code;
        });
      }
    );
  }
  assert.deepEqual(seen, { 401: "auth", 429: "rate_limit", 503: "unavailable" });
  let network;
  await streamModel([{ role: "user", content: "hi" }], () => {}, {
    configuration: { baseURL: "http://localhost:1/v1" },
  }).catch((err) => {
    network = describeFailure(err).code;
  });
  assert.equal(network, "unavailable");
});

test("tells an account out of credit apart from a rate limit", async () => {
  let code;
  await withFakeOpenAI(
    (_body, res) => {
      res.writeHead(429, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "You exceeded your current quota", type: "insufficient_quota", code: "insufficient_quota" } }));
    },
    async (configuration) => {
      await streamModel([{ role: "user", content: "hi" }], () => {}, { configuration }).catch((err) => {
        code = describeFailure(err).code;
      });
    }
  );
  assert.equal(code, "quota");
  assert.doesNotMatch(describeFailure(withStatus(429)).error, /credit/);
});

test("gives up on a provider that stops answering and reports it as unavailable", { timeout: 5000 }, async () => {
  await withFakeOpenAI(
    () => {},
    async (configuration) => {
      const started = Date.now();
      const err = await streamModel([{ role: "user", content: "hi" }], () => {}, {
        configuration,
        timeout: 150,
      }).catch((e) => e);
      assert.ok(err instanceof Error);
      assert.equal(describeFailure(err).code, "unavailable");
      assert.ok(Date.now() - started < 3000);
    }
  );
});
