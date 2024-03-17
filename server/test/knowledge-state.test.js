import { test } from "node:test";
import assert from "node:assert/strict";
import { indexInBackground, readyNotes } from "../src/knowledge-state.js";

test("is indexing while the load runs, then ready with the knowledge", async () => {
  let finish;
  const knowledge = { noteCount: 2 };
  const notes = indexInBackground(() => new Promise((r) => (finish = r)));
  assert.equal(notes.state, "indexing");
  assert.equal(notes.knowledge, null);
  finish(knowledge);
  await notes.settled;
  assert.equal(notes.state, "ready");
  assert.equal(notes.knowledge, knowledge);
});

test("a failed load is failed, keeps no knowledge and logs only the error type", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const err = new Error("Incorrect API key provided: sk-secret-123");
  err.status = 401;
  const notes = indexInBackground(() => Promise.reject(err));
  await notes.settled;
  assert.equal(notes.state, "failed");
  assert.equal(notes.knowledge, null);
  const line = logged.mock.calls.map((c) => c.arguments.join(" ")).join("\n");
  assert.ok(!line.includes("sk-secret-123"));
  assert.match(line, /401/);
});

test("a load that throws before returning a promise is failed too", async (t) => {
  t.mock.method(console, "error", () => {});
  const notes = indexInBackground(() => {
    throw new Error("boom");
  });
  await notes.settled;
  assert.equal(notes.state, "failed");
});

test("readyNotes wraps an already loaded knowledge, or none", () => {
  const knowledge = { noteCount: 1 };
  assert.deepEqual([readyNotes(knowledge).state, readyNotes(knowledge).knowledge], ["ready", knowledge]);
  assert.deepEqual([readyNotes(null).state, readyNotes(null).knowledge], ["off", null]);
});

test("says in plain words why the notes folder could not be used", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const cases = [
    [Object.assign(new Error("ENOENT: no such file or directory, scandir '/x'"), { code: "ENOENT" }), /the notes folder does not exist/],
    [Object.assign(new Error("ENOTDIR: not a directory"), { code: "ENOTDIR" }), /the notes folder is not a folder/],
    [Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }), /the notes folder cannot be read/],
    [Object.assign(new Error("The notes folder has more than 3 notes."), { code: "NOTES_TOO_LARGE" }), /more than 3 notes/],
  ];
  for (const [err, expected] of cases) {
    logged.mock.resetCalls();
    await indexInBackground(() => Promise.reject(err)).settled;
    assert.match(logged.mock.calls.map((c) => c.arguments.join(" ")).join("\n"), expected, err.code);
  }
});

test("logs how long indexing took once the notes are ready", async () => {
  const lines = [];
  const times = [1000, 3500];
  await indexInBackground(async () => ({ noteCount: 1 }), { now: () => times.shift(), log: (line) => lines.push(line) }).settled;
  assert.deepEqual(lines, ["notes ready after 2.5 s"]);
});
