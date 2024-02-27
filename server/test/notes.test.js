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

test("does not follow symlinks out of the notes folder", async () => {
  await withDir({ "outside/secret.md": "do not read", "notes/keep.md": "keep" }, async (root) => {
    const dir = path.join(root, "notes");
    await fs.symlink(path.join(root, "outside", "secret.md"), path.join(dir, "link.md"));
    await fs.symlink(path.join(root, "outside"), path.join(dir, "linked-dir"));
    assert.deepEqual(await loadNotes(dir), [{ source: "keep.md", text: "keep" }]);
  });
});

test("skips hidden files and folders such as .obsidian and .git", async () => {
  await withDir(
    { "keep.md": "keep", ".hidden.md": "no", ".obsidian/workspace.md": "no", ".git/notes.md": "no" },
    async (dir) => {
      assert.deepEqual((await loadNotes(dir)).map((n) => n.source), ["keep.md"]);
    }
  );
});

test("skips files larger than one megabyte", async () => {
  await withDir({ "small.md": "small", "huge.md": "x".repeat(1024 * 1024 + 1) }, async (dir) => {
    assert.deepEqual((await loadNotes(dir)).map((n) => n.source), ["small.md"]);
  });
});

test("strips a byte order mark and normalises Windows line endings", async () => {
  await withDir({ "win.md": "﻿# Title\r\nline one\r\nline two\rline three" }, async (dir) => {
    assert.deepEqual(await loadNotes(dir), [
      { source: "win.md", text: "# Title\nline one\nline two\nline three" },
    ]);
  });
});

test("skips a note that cannot be read and keeps the others", async (t) => {
  t.mock.method(console, "error", () => {});
  await withDir({ "ok.md": "fine", "locked.md": "secret" }, async (dir) => {
    await fs.chmod(path.join(dir, "locked.md"), 0o000);
    assert.deepEqual((await loadNotes(dir)).map((n) => n.source), ["ok.md"]);
  });
});

test("skips notes that are empty or only whitespace", async () => {
  await withDir({ "empty.md": "", "blank.md": " \n\n ", "real.md": "text" }, async (dir) => {
    assert.deepEqual((await loadNotes(dir)).map((n) => n.source), ["real.md"]);
  });
});

test("refuses a folder with more notes or more text than the limits, before anything is embedded", async () => {
  await withDir({ "a.md": "one", "b.md": "two", "c.md": "three" }, async (dir) => {
    await assert.rejects(loadNotes(dir, { maxNotes: 2 }), { code: "NOTES_TOO_LARGE", message: /more than 2 notes or 2000000 characters/ });
    await assert.rejects(loadNotes(dir, { maxChars: 10 }), { code: "NOTES_TOO_LARGE", message: /more than 1000 notes or 10 characters/ });
    assert.equal((await loadNotes(dir, { maxNotes: 3, maxChars: 11 })).length, 3);
  });
});

test("orders notes by path the same way in every locale", async () => {
  await withDir({ "b.md": "b", "a.md": "a", "C.md": "c", "_x.md": "x", "sub/a.md": "s" }, async (dir) => {
    const sources = (await loadNotes(dir)).map((n) => n.source);
    assert.deepEqual(sources, ["C.md", "_x.md", "a.md", "b.md", "sub/a.md"]);
  });
});
