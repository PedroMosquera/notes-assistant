import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chunkNotes } from "../src/chunks.js";
import { loadNotes } from "../src/notes.js";

const sampleNotes = fileURLToPath(new URL("../../sample-notes", import.meta.url));
const questions = JSON.parse(await readFile(new URL("../eval/questions.json", import.meta.url), "utf8"));

test("every evaluation question expects a real note and section", async () => {
  const docs = await chunkNotes(await loadNotes(sampleNotes));
  const sources = new Set(docs.map((d) => d.metadata.source));
  const sections = new Set(docs.map((d) => `${d.metadata.source}\0${d.metadata.heading}`));
  for (const { question, expect } of questions) {
    assert.ok(expect.length > 0, question);
    for (const e of expect) {
      assert.ok(sources.has(e.source), `${question}: no note ${e.source}`);
      if (e.heading !== undefined) assert.ok(sections.has(`${e.source}\0${e.heading}`), `${question}: no section ${e.heading}`);
    }
  }
});

test("evaluation questions are written out and asked once", () => {
  assert.ok(questions.length >= 20);
  assert.ok(questions.every((q) => typeof q.question === "string" && q.question.trim().length > 0));
  assert.equal(new Set(questions.map((q) => q.question.toLowerCase())).size, questions.length);
});

test("every sample note is the expected answer of at least five questions", async () => {
  const notes = await loadNotes(sampleNotes);
  const asked = (source) => questions.filter((q) => q.expect.some((e) => e.source === source)).length;
  for (const note of notes) assert.ok(asked(note.source) >= 5, `${note.source}: ${asked(note.source)} questions`);
});
