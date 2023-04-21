import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkNotes } from "../src/chunks.js";

test("splits a long note into chunks that all name their source", async () => {
  const paragraph = "A sentence about bread. ".repeat(20).trim();
  const docs = await chunkNotes([{ source: "bread.md", text: Array(6).fill(paragraph).join("\n\n") }]);
  assert.ok(docs.length > 1);
  assert.ok(docs.every((d) => d.metadata.source === "bread.md"));
  assert.ok(docs.every((d) => d.pageContent.length <= 800));
});

test("keeps a short note as one chunk and keeps notes apart", async () => {
  const docs = await chunkNotes([
    { source: "a.md", text: "alpha" },
    { source: "b.md", text: "beta" },
  ]);
  assert.deepEqual(
    docs.map((d) => [d.metadata.source, d.pageContent]),
    [
      ["a.md", "alpha"],
      ["b.md", "beta"],
    ]
  );
});
