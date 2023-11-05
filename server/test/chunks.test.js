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

test("a heading stays with the text under it instead of ending the previous chunk", async () => {
  const body = (word) => `${word} `.repeat(100).trim();
  const text = `# Bread\n\n## Starter\n\n${body("feed")}\n\n## Baking\n\n${body("bake")}`;
  const docs = await chunkNotes([{ source: "bread.md", text }]);
  const baking = docs.find((d) => d.pageContent.includes("bake"));
  assert.ok(baking.pageContent.startsWith("## Baking"), baking.pageContent.slice(0, 40));
  assert.ok(!docs.some((d) => d.pageContent.trimEnd().endsWith("## Baking")));
});

const section = (word) => `${word} `.repeat(100).trim();

test("each chunk records the path of headings it sits under", async () => {
  const text = [
    "# Bread",
    "## Starter",
    section("feed"),
    "### Water",
    section("water"),
    "## Baking",
    section("bake"),
  ].join("\n\n");
  const docs = await chunkNotes([{ source: "bread.md", text }]);
  const headingOf = (word) => docs.find((d) => d.pageContent.includes(word)).metadata.heading;
  assert.equal(headingOf("feed"), "Bread > Starter");
  assert.equal(headingOf("water"), "Bread > Starter > Water");
  assert.equal(headingOf("bake"), "Bread > Baking");
});

test("a chunk before any heading has no heading, and code comments are not headings", async () => {
  const text = "Intro line.\n\n```sh\n# not a heading\n```\n\n## Real\n\n" + "body ".repeat(160).trim();
  const docs = await chunkNotes([{ source: "n.md", text }]);
  assert.equal(docs[0].metadata.heading, undefined);
  assert.ok(docs.every((d) => d.metadata.heading === undefined || d.metadata.heading === "Real"));
  assert.ok(docs.some((d) => d.metadata.heading === "Real"));
});

test("identical text under two headings gets each heading, not the first one's", async () => {
  const p1 = "alpha ".repeat(100).trim();
  const p2 = "omega ".repeat(100).trim();
  const text = `# Notes\n\n## First\n\n${p1}\n\n${p2}\n\n## Second\n\n${p1}\n\n${p2}`;
  const docs = await chunkNotes([{ source: "n.md", text }]);
  const withP2 = docs.filter((d) => d.pageContent.trim() === p2);
  assert.deepEqual(withP2.map((d) => d.metadata.heading), ["Notes > First", "Notes > Second"]);
});

test("a long paragraph is split with an overlap so a sentence at the cut is in both chunks", async () => {
  const words = Array.from({ length: 300 }, (_, i) => `w${i}`);
  const docs = await chunkNotes([{ source: "n.md", text: words.join(" ") }]);
  assert.ok(docs.length > 1);
  const last = docs[0].pageContent.split(" ").at(-1);
  assert.ok(docs[1].pageContent.split(" ").includes(last), "the second chunk repeats the end of the first");
});
