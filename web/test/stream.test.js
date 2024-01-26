import { test } from "node:test";
import assert from "node:assert/strict";
import { readChatEvents, readEvents } from "../src/stream.js";

function bodyOf(chunks) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(typeof c === "string" ? enc.encode(c) : c);
      controller.close();
    },
  });
}

async function collect(body) {
  const out = [];
  for await (const e of readEvents(body)) out.push(e);
  return out;
}

test("parses events that arrive split across chunks", async () => {
  const events = await collect(
    bodyOf(["event: tok", 'en\ndata: {"token":"Hel"}\n', '\nevent: token\ndata: {"token":"lo"}\n\nevent: done\ndata: {}\n\n'])
  );
  assert.deepEqual(events, [
    { event: "token", data: { token: "Hel" } },
    { event: "token", data: { token: "lo" } },
    { event: "done", data: {} },
  ]);
});

test("keeps a multi-byte character that is split between chunks", async () => {
  const bytes = new TextEncoder().encode('event: token\ndata: {"token":"café"}\n\n');
  const cut = bytes.indexOf(0xc3) + 1;
  const events = await collect(bodyOf([bytes.slice(0, cut), bytes.slice(cut)]));
  assert.deepEqual(events, [{ event: "token", data: { token: "café" } }]);
});

test("reads several events from one chunk and skips comment lines", async () => {
  const events = await collect(
    bodyOf([': keep-alive\n\nevent: token\ndata: {"token":"a"}\n\nevent: token\ndata: {"token":"b"}\n\n'])
  );
  assert.deepEqual(events, [
    { event: "token", data: { token: "a" } },
    { event: "token", data: { token: "b" } },
  ]);
});

test("reads events whose lines end in CRLF, even when the CR and LF arrive apart", async () => {
  const events = await collect(
    bodyOf(['event: token\r\ndata: {"token":"a"}\r\n\r', '\nevent: done\r\ndata: {}\r\n\r\n'])
  );
  assert.deepEqual(events, [
    { event: "token", data: { token: "a" } },
    { event: "done", data: {} },
  ]);
});

test("drops an event that was cut off before its blank line", async () => {
  assert.deepEqual(await collect(bodyOf(['event: token\ndata: {"token":"a"}'])), []);
});

const drain = async (body) => {
  const out = [];
  for await (const e of readChatEvents(body)) out.push(e.event);
  return out;
};

test("a reply that ends without done or error is not taken as finished", async () => {
  await assert.rejects(drain(bodyOf(['event: token\ndata: {"token":"Hel"}\n\n'])), /ended early/);
});

test("a reply that ends with done or error ends normally", async () => {
  assert.deepEqual(await drain(bodyOf(['event: token\ndata: {"token":"a"}\n\nevent: done\ndata: {}\n\n'])), ["token", "done"]);
  assert.deepEqual(await drain(bodyOf(['event: error\ndata: {"error":"x","code":"unknown"}\n\n'])), ["error"]);
});
