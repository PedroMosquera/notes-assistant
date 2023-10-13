import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadKnowledge } from "../src/knowledge.js";
import { WordEmbeddings } from "./helpers/word-embeddings.js";

const sampleNotes = fileURLToPath(new URL("../../sample-notes", import.meta.url));

test("finds the right sample note for each question", async () => {
  const knowledge = await loadKnowledge(sampleNotes, new WordEmbeddings());
  assert.equal(knowledge.noteCount, 5);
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
