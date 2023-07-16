import { test } from "node:test";
import assert from "node:assert/strict";
import { ServerError, describeError } from "../src/failure.js";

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
