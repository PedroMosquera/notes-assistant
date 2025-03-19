import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cachedEmbeddings } from "../src/embedding-cache.js";
import { loadKnowledge, reloadKnowledge } from "../src/knowledge.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

const sampleNotes = fileURLToPath(new URL("../../sample-notes", import.meta.url));

test("finds the right sample note for each question", async () => {
  const knowledge = await loadKnowledge(sampleNotes, new WordEmbeddings());
  assert.equal(knowledge.noteCount, 8);
  assert.ok(knowledge.chunkCount >= 5);
  const cases = [
    ["When do we fly to Lisbon and which tram should we take?", "lisbon-trip.md"],
    ["How often does the NAS back up the laptops?", "home-network.md"],
    ["How long do I bake the sourdough loaf in the Dutch oven?", "sourdough.md"],
    ["Which beds get the beans?", "projects/garden.md"],
    ["What am I reading next?", "reading.md"],
  ];
  for (const [question, source] of cases) {
    const [best] = await knowledge.search(question, 1);
    assert.equal(best.source, source, question);
  }
});

test("readNote returns a whole note only for an exact indexed path", async () => {
  const knowledge = await loadKnowledge(sampleNotes, new WordEmbeddings());
  assert.match(knowledge.readNote("lisbon-trip.md"), /Flights: out on Friday 12 May/);
  assert.match(knowledge.readNote("projects/garden.md"), /Garden plan/);
  for (const bad of ["../package.json", "/etc/passwd", "lisbon-trip", "LISBON-TRIP.MD", "__proto__", "constructor", "", undefined, 7]) {
    assert.equal(knowledge.readNote(bad), undefined, String(bad));
  }
});

test("readNote takes the name the model was shown, and refuses names that collide once escaped", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "notes-"));
  await writeFile(path.join(dir, 'a"b.md'), "quoted note");
  await writeFile(path.join(dir, "a_b.md"), "underscore note");
  await writeFile(path.join(dir, "x<y>.md"), "angle note");
  await writeFile(path.join(dir, "plain.md"), "plain note");
  const knowledge = await loadKnowledge(dir, new WordEmbeddings());
  assert.equal(knowledge.readNote("x_y_.md"), "angle note");
  assert.equal(knowledge.readNote("plain.md"), "plain note");
  assert.equal(knowledge.readNote("a_b.md"), undefined);
  assert.equal(knowledge.readNote('a"b.md'), undefined);
});

async function withNotesFolder(files, fn) {
  const dir = await mkdtemp(path.join(tmpdir(), "notes-"));
  for (const [name, text] of Object.entries(files)) await writeFile(path.join(dir, name), text);
  const cache = path.join(dir, "..", `${path.basename(dir)}-cache.json`);
  try {
    await fn(dir, cache);
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(cache, { force: true });
  }
}

test("reloading an unchanged folder keeps the index and embeds nothing", async () => {
  await withNotesFolder({ "a.md": "alpha text", "b.md": "beta text" }, async (dir, cache) => {
    const inner = new WordEmbeddings();
    const embeddings = cachedEmbeddings(inner, cache, "m1");
    const first = await loadKnowledge(dir, embeddings);
    const { knowledge, changes } = await reloadKnowledge(dir, embeddings, first);
    assert.equal(knowledge, first);
    assert.deepEqual(changes, { added: [], changed: [], removed: [] });
    assert.deepEqual(inner.calls, [2]);
  });
});

test("reloading after an edit, an addition and a removal finds the new text and embeds only what changed", async () => {
  await withNotesFolder({ "a.md": "alpha text", "b.md": "beta text", "c.md": "gamma text" }, async (dir, cache) => {
    const inner = new WordEmbeddings();
    const embeddings = cachedEmbeddings(inner, cache, "m1");
    const first = await loadKnowledge(dir, embeddings);
    await writeFile(path.join(dir, "a.md"), "alpha changed zebra");
    await writeFile(path.join(dir, "d.md"), "delta text");
    await rm(path.join(dir, "c.md"));
    const { knowledge, changes } = await reloadKnowledge(dir, embeddings, first);
    assert.deepEqual(changes, { added: ["d.md"], changed: ["a.md"], removed: ["c.md"] });
    assert.deepEqual(inner.calls, [3, 2]);
    assert.equal(knowledge.noteCount, 3);
    assert.equal((await knowledge.search("zebra", 1))[0].source, "a.md");
    assert.equal(knowledge.readNote("c.md"), undefined);
    assert.equal(knowledge.readNote("d.md"), "delta text");
    assert.equal(first.readNote("c.md"), "gamma text");
  });
});

test("any one kind of change alone is enough to rebuild", async () => {
  await withNotesFolder({ "a.md": "alpha text", "b.md": "beta text" }, async (dir, cache) => {
    const embeddings = cachedEmbeddings(new WordEmbeddings(), cache, "m1");
    let current = await loadKnowledge(dir, embeddings);
    for (const act of [() => writeFile(path.join(dir, "a.md"), "alpha edited"), () => writeFile(path.join(dir, "c.md"), "new"), () => rm(path.join(dir, "b.md"))]) {
      await act();
      const { knowledge } = await reloadKnowledge(dir, embeddings, current);
      assert.notEqual(knowledge, current);
      current = knowledge;
    }
  });
});

test("reloading with nothing loaded yet builds the knowledge and reports every note as added", async () => {
  await withNotesFolder({ "a.md": "alpha text", "b.md": "beta text" }, async (dir) => {
    const { knowledge, changes } = await reloadKnowledge(dir, new WordEmbeddings(), null);
    assert.equal(knowledge.noteCount, 2);
    assert.deepEqual(changes, { added: ["a.md", "b.md"], changed: [], removed: [] });
  });
  await withNotesFolder({}, async (dir) => {
    const { knowledge, changes } = await reloadKnowledge(dir, new WordEmbeddings(), null);
    assert.equal(knowledge.noteCount, 0);
    assert.deepEqual(changes, { added: [], changed: [], removed: [] });
  });
});
