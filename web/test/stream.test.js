import { test } from "node:test";
import assert from "node:assert/strict";
import { readEvents } from "../src/stream.js";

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
