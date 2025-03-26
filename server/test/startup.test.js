import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { configProblems, listenFailure, setupLines, webAppProblem } from "../src/startup.js";

test("says at startup when the key is missing, before the first chat fails on it", () => {
  assert.match(setupLines({ NOTES_DIR: "notes" }).join("\n"), /OPENAI_API_KEY is not set/);
  assert.doesNotMatch(setupLines({ OPENAI_API_KEY: "sk-x", NOTES_DIR: "notes" }).join("\n"), /OPENAI_API_KEY/);
});

test("says whether the notes are used and never prints the key", () => {
  assert.match(setupLines({ OPENAI_API_KEY: "sk-secret" }).join("\n"), /NOTES_DIR is not set/);
  assert.match(setupLines({ OPENAI_API_KEY: "sk-secret", NOTES_DIR: "/home/me/notes" }).join("\n"), /notes from \/home\/me\/notes/);
  assert.doesNotMatch(setupLines({ OPENAI_API_KEY: "sk-secret", NOTES_DIR: "x" }).join("\n"), /sk-secret/);
});

test("says what to do when the port cannot be used, and leaves other errors alone", () => {
  assert.match(listenFailure({ code: "EADDRINUSE" }, 3001), /port 3001 is already in use.*set PORT/i);
  assert.match(listenFailure({ code: "EACCES" }, 80), /port 80.*set PORT/i);
  assert.equal(listenFailure({ code: "EMFILE" }, 3001), null);
});

test("accepts a setup with no PORT, a usable PORT and a notes folder", () => {
  assert.deepEqual(configProblems({}), []);
  for (const port of ["1", "3001", "65535", " 8080 "]) assert.deepEqual(configProblems({ PORT: port }), [], port);
  assert.deepEqual(configProblems({ NOTES_DIR: "notes" }), []);
});

test("names a PORT that is not a whole number from 1 to 65535, without echoing a long value", () => {
  for (const port of ["abc", "0", "65536", "-1", "30.5", "3001x", "0x1F", "1e3"]) {
    const [problem, ...more] = configProblems({ PORT: port });
    assert.match(problem, /^PORT must be a whole number from 1 to 65535, not /, port);
    assert.deepEqual(more, []);
  }
  assert.ok(configProblems({ PORT: "x".repeat(500) })[0].length < 150);
});

test("names a NOTES_DIR that holds only spaces", () => {
  assert.match(configProblems({ NOTES_DIR: "   " })[0], /^NOTES_DIR is set but empty/);
  assert.deepEqual(configProblems({ NOTES_DIR: "" }), []);
});

test("reports every problem at once", () => {
  assert.equal(configProblems({ PORT: "abc", NOTES_DIR: " " }).length, 2);
});

test("serving the web app needs it built first, and says how", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "dist-"));
  assert.match(await webAppProblem(dir), /The web app is not built\. Run npm run build, or start with npm start, which builds it\./);
  await writeFile(path.join(dir, "index.html"), "<!doctype html>");
  assert.equal(await webAppProblem(dir), null);
});
