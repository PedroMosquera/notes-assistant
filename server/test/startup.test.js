import { test } from "node:test";
import assert from "node:assert/strict";
import { setupLines } from "../src/startup.js";

test("says at startup when the key is missing, before the first chat fails on it", () => {
  assert.match(setupLines({ NOTES_DIR: "notes" }).join("\n"), /OPENAI_API_KEY is not set/);
  assert.doesNotMatch(setupLines({ OPENAI_API_KEY: "sk-x", NOTES_DIR: "notes" }).join("\n"), /OPENAI_API_KEY/);
});

test("says whether the notes are used and never prints the key", () => {
  assert.match(setupLines({ OPENAI_API_KEY: "sk-secret" }).join("\n"), /NOTES_DIR is not set/);
  assert.match(setupLines({ OPENAI_API_KEY: "sk-secret", NOTES_DIR: "/home/me/notes" }).join("\n"), /notes from \/home\/me\/notes/);
  assert.doesNotMatch(setupLines({ OPENAI_API_KEY: "sk-secret", NOTES_DIR: "x" }).join("\n"), /sk-secret/);
});
