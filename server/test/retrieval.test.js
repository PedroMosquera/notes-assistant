import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIndex, retrieve } from "../src/retrieval.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

const notes = [
  { source: "bread.md", text: "Feed the sourdough starter and bake the loaf in a Dutch oven." },
  { source: "network.md", text: "The router and the NAS share a subnet. Backups run at night." },
  { source: "garden.md", text: "Plant tomatoes and basil after the last frost." },
];

test("returns the note closest to the question first", async () => {
  const index = await buildIndex(notes, new WordEmbeddings());
  const [best] = await retrieve(index, "How do I feed my sourdough starter?", 2);
  assert.equal(best.source, "bread.md");
  assert.match(best.text, /sourdough/);
});

test("returns at most k chunks", async () => {
  const index = await buildIndex(notes, new WordEmbeddings());
  assert.equal((await retrieve(index, "backups", 2)).length, 2);
  assert.equal((await retrieve(index, "backups", 1)).length, 1);
});

test("returns six chunks by default", async () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ source: `n${i}.md`, text: `trip item ${i}` }));
  const index = await buildIndex(many, new WordEmbeddings());
  assert.equal((await retrieve(index, "trip")).length, 6);
});

test("stops adding chunks once the note text would pass the character budget", async () => {
  const long = Array.from({ length: 6 }, (_, i) => ({ source: `n${i}.md`, text: `trip ${i} ${"x".repeat(90)}` }));
  const index = await buildIndex(long, new WordEmbeddings());
  const chunks = await retrieve(index, "trip", 6, 250);
  assert.equal(chunks.length, 2);
  assert.ok(chunks.reduce((n, c) => n + c.text.length, 0) <= 250);
  assert.equal((await retrieve(index, "trip", 6, 10_000)).length, 6);
  const exact = chunks.reduce((n, c) => n + c.text.length, 0);
  assert.equal((await retrieve(index, "trip", 6, exact)).length, 2);
  assert.equal((await retrieve(index, "trip", 6, exact - 1)).length, 1);
});

test("always returns the best chunk even when it alone is over the budget", async () => {
  const index = await buildIndex([{ source: "a.md", text: `trip ${"x".repeat(300)}` }], new WordEmbeddings());
  assert.equal((await retrieve(index, "trip", 6, 100)).length, 1);
});

test("returns the heading path of each chunk when the note has headings", async () => {
  const filler = "unrelated ".repeat(60).trim();
  const text = `# Bread\n\n## Oven\n\n${filler}\n\n## Starter\n\nFeed the sourdough starter daily. ${filler}`;
  const index = await buildIndex([{ source: "bread.md", text }], new WordEmbeddings());
  const [chunk] = await retrieve(index, "sourdough starter", 1);
  assert.match(chunk.text, /sourdough/);
  assert.equal(chunk.heading, "Bread > Starter");
});

test("the heading path counts when matching, but the text sent to the model stays unchanged", async () => {
  const para = (word) => `${word} `.repeat(90).trim();
  const text = `# Bread\n\n## Starter\n\n${para("flour")}\n\n${para("water")}\n\n${para("salt")}`;
  const index = await buildIndex(
    [
      { source: "a-garden.md", text: "tomatoes basil frost" },
      { source: "b-garden.md", text: "carrots peas rain" },
      { source: "z-bread.md", text },
    ],
    new WordEmbeddings()
  );
  const chunks = await retrieve(index, "starter", 3);
  assert.deepEqual(chunks.map((c) => c.source), ["z-bread.md", "z-bread.md", "z-bread.md"]);
  const later = chunks.find((c) => !/starter/i.test(c.text));
  assert.equal(later.heading, "Bread > Starter");
});

test("the same text in two notes is sent once, so a copy does not use up the budget", async () => {
  const text = "Feed the sourdough starter and bake the loaf.";
  const index = await buildIndex(
    [
      { source: "a-copy.md", text },
      { source: "b-original.md", text },
      { source: "c-other.md", text: "Plant tomatoes and basil after the last frost." },
    ],
    new WordEmbeddings()
  );
  const chunks = await retrieve(index, "sourdough starter", 3);
  assert.equal(chunks.filter((c) => c.text === text).length, 1);
  assert.equal(chunks.length, 2);
});

// Vectors are chosen so the cosine order is known: the question points along
// the first axis.
function fixedEmbeddings(vectors) {
  return {
    embedQuery: async () => [1, 0],
    embedDocuments: async (texts) => texts.map((t) => vectors[t]),
  };
}

test("a chunk with the question's own words moves ahead of a slightly closer one", async () => {
  const exact = "Router password is on the sticker.";
  const close = "Network notes and other words.";
  const index = await buildIndex(
    [
      { source: "a.md", text: close },
      { source: "b.md", text: exact },
    ],
    fixedEmbeddings({ [exact]: [0.9, 0.436], [close]: [0.95, 0.312] })
  );
  const chunks = await retrieve(index, "router password", 2);
  assert.deepEqual(chunks.map((c) => c.source), ["b.md", "a.md"]);
});

test("words alone do not beat a clearly closer chunk", async () => {
  const exact = "Router password is on the sticker.";
  const close = "Network notes and other words.";
  const index = await buildIndex(
    [
      { source: "a.md", text: close },
      { source: "b.md", text: exact },
    ],
    fixedEmbeddings({ [exact]: [0.5, 0.866], [close]: [0.95, 0.312] })
  );
  const chunks = await retrieve(index, "router password", 2);
  assert.deepEqual(chunks.map((c) => c.source), ["a.md", "b.md"]);
});

test("a chunk outside the closest k can come in on its words", async () => {
  const texts = ["alpha one", "alpha two", "alpha three", "router password list"];
  const vectors = { "alpha one": [1, 0], "alpha two": [0.99, 0.14], "alpha three": [0.98, 0.2], "router password list": [0.92, 0.392] };
  const index = await buildIndex(texts.map((text, i) => ({ source: `n${i}.md`, text })), fixedEmbeddings(vectors));
  const [first] = await retrieve(index, "router password", 1);
  assert.equal(first.source, "n3.md");
});

test("one note gives at most three chunks, so a long note does not crowd out the rest", async () => {
  const long = Array.from({ length: 5 }, (_, i) => `trip part${i} ${"x".repeat(700)}`).join("\n\n");
  const index = await buildIndex(
    [
      { source: "a-long.md", text: long },
      { source: "b-short.md", text: "trip dates" },
      { source: "c-short.md", text: "trip budget" },
    ],
    new WordEmbeddings()
  );
  const chunks = await retrieve(index, "trip", 6, 100_000);
  assert.equal(chunks.filter((c) => c.source === "a-long.md").length, 3);
  assert.equal(chunks.length, 5);
  assert.ok(chunks.some((c) => c.source === "b-short.md") && chunks.some((c) => c.source === "c-short.md"));
});

test("a copy of a chunk with a word changed is sent once", async () => {
  const text = "Feed the sourdough starter every morning with equal parts flour and water, then bake the loaf in a Dutch oven at high heat.";
  const index = await buildIndex(
    [
      { source: "a-copy.md", text: text.replace("high", "very high") },
      { source: "b-original.md", text },
      { source: "c-other.md", text: "Plant tomatoes and basil after the last frost." },
    ],
    new WordEmbeddings()
  );
  const chunks = await retrieve(index, "sourdough starter", 3);
  assert.equal(chunks.filter((c) => /sourdough/.test(c.text)).length, 1);
});
