import { test } from "node:test";
import assert from "node:assert/strict";
import { ServerError, describeError, errorFromResponse } from "../src/failure.js";

test("offers Retry when trying again can work", () => {
  for (const code of ["rate_limit", "unavailable", "unknown"]) {
    const shown = describeError(new ServerError("Server text.", code));
    assert.equal(shown.retry, true, code);
    assert.equal(shown.text, "Server text.");
  }
});

test("a rejected key says retrying will not help and offers no Retry", () => {
  const shown = describeError(new ServerError("The server's OpenAI key was rejected.", "auth"));
  assert.equal(shown.retry, false);
  assert.match(shown.text, /key was rejected/);
  assert.match(shown.text, /Retrying will not help/);
});

test("an account out of credit says what to do and offers no Retry", () => {
  const shown = describeError(new ServerError("The OpenAI account is out of credit or at its usage limit.", "quota"));
  assert.equal(shown.retry, false);
  assert.match(shown.text, /out of credit/);
  assert.match(shown.text, /Add credit or raise the usage limit in the OpenAI account, then try again\./);
});

test("a request the server refused offers no Retry and shows the server's reason", () => {
  const shown = describeError(new ServerError("The conversation is too long.", "request"));
  assert.deepEqual(shown, { text: "The conversation is too long.", retry: false });
});

test("a network failure in the browser gets its own text and Retry", () => {
  const shown = describeError(new TypeError("Failed to fetch"));
  assert.equal(shown.retry, true);
  assert.match(shown.text, /reach the server/);
  assert.ok(!shown.text.includes("Failed to fetch"));
});

test("anything else gets a generic text instead of the raw error message", () => {
  const shown = describeError(new SyntaxError("Unexpected token < in JSON at position 0"));
  assert.deepEqual(shown, { text: "Something went wrong. Try again.", retry: true });
});

test("uses the server's JSON reason for a refused request", async () => {
  const res = new Response(JSON.stringify({ error: "The conversation is too long." }), { status: 400 });
  const err = await errorFromResponse(res);
  assert.deepEqual(describeError(err), { text: "The conversation is too long.", retry: false });
});

test("a 4xx with a body that is not JSON is a request error without Retry", async () => {
  const err = await errorFromResponse(new Response("<html>Payload Too Large</html>", { status: 413 }));
  const shown = describeError(err);
  assert.equal(shown.retry, false);
  assert.ok(!shown.text.includes("<html>"));
});

test("a 5xx with a body that is not JSON can be retried", async () => {
  const err = await errorFromResponse(new Response("Bad gateway", { status: 502 }));
  const shown = describeError(err);
  assert.equal(shown.retry, true);
  assert.ok(!shown.text.includes("Bad gateway"));
});

test("JSON without an error text falls back to the generic message and never shows an object", async () => {
  for (const body of ['{"message":"x"}', '{"error":{"code":1}}', "null"]) {
    const err = await errorFromResponse(new Response(body, { status: 400 }));
    const shown = describeError(err);
    assert.equal(shown.text, "The server refused the request.", body);
    assert.equal(shown.retry, false);
  }
});

test("the server's own rate limit shows its text and offers Retry, also without a JSON body", async () => {
  const limited = await errorFromResponse(new Response(JSON.stringify({ error: "Too many messages. Try again in 12 seconds." }), { status: 429 }));
  assert.deepEqual(describeError(limited), { text: "Too many messages. Try again in 12 seconds.", retry: true });
  const bare = describeError(await errorFromResponse(new Response("", { status: 429 })));
  assert.equal(bare.retry, true);
  assert.match(bare.text, /Too many/);
});

test("a refused request carries the server's request id into the shown text", async () => {
  const res = new Response(JSON.stringify({ error: "The conversation is too long." }), { status: 400, headers: { "X-Request-Id": "ab12cd34" } });
  const shown = describeError(await errorFromResponse(res));
  assert.deepEqual(shown, { text: "The conversation is too long. (Reference ab12cd34.)", retry: false });
});

test("an error event of the reply carries the request id too, also with a fixed advice added", () => {
  const shown = describeError(new ServerError("The server's OpenAI key was rejected.", "auth", "ab12cd34"));
  assert.match(shown.text, /Retrying will not help until the key is fixed on the server\. \(Reference ab12cd34\.\)$/);
});

test("the id is left out when the response has none", async () => {
  const res = new Response("<html>", { status: 502 });
  assert.ok(!describeError(await errorFromResponse(res)).text.includes("Reference"));
});
