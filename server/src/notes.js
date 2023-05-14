import { promises as fs } from "node:fs";
import path from "node:path";

const MAX_NOTE_BYTES = 1024 * 1024;

// Symlinks are skipped, so a link cannot pull in files from outside dir.
// Returns [{ source, text }] for every markdown file under dir, with source
// relative to dir and sorted so the result does not depend on directory order.
export async function loadNotes(dir) {
  const notes = [];
  async function walk(current) {
    for (const name of await fs.readdir(current)) {
      if (name.startsWith(".")) continue;
      const full = path.join(current, name);
      const stat = await fs.lstat(full);
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) {
        await walk(full);
      } else if (name.endsWith(".md") && stat.size <= MAX_NOTE_BYTES) {
        const source = path.relative(dir, full).split(path.sep).join("/");
        try {
          const text = (await fs.readFile(full, "utf8")).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
          if (text.trim()) notes.push({ source, text });
        } catch (err) {
          console.error(`skipped unreadable note ${source}:`, err.code);
        }
      }
    }
  }
  await walk(dir);
  return notes.sort((a, b) => a.source.localeCompare(b.source));
}
