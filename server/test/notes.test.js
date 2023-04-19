import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadNotes } from "../src/notes.js";

async function withDir(files, fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "notes-"));
  try {
    for (const [name, text] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
      await fs.writeFile(path.join(dir, name), text);
    }
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("reads markdown files recursively with sources relative to the folder", async () => {
  await withDir(
    { "b.md": "second", "a.md": "first", "sub/c.md": "third", "ignore.txt": "no" },
    async (dir) => {
      assert.deepEqual(await loadNotes(dir), [
        { source: "a.md", text: "first" },
        { source: "b.md", text: "second" },
        { source: "sub/c.md", text: "third" },
      ]);
    }
  );
});
