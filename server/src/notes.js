import { promises as fs } from "node:fs";
import path from "node:path";

const MAX_NOTE_BYTES = 1024 * 1024;
// Every note is sent to the embeddings API, which is billed, so a folder chosen
// by mistake (a home directory, a repository) must not be indexed whole.
const MAX_NOTES = 1000;
const MAX_TOTAL_CHARS = 2_000_000;

// Symlinks are skipped, so a link cannot pull in files from outside dir.
// Returns [{ source, text }] for every markdown file under dir, with source
// relative to dir and sorted so the result depends on neither directory order
// nor the locale, which localeCompare would follow.
export async function loadNotes(dir, { maxNotes = MAX_NOTES, maxChars = MAX_TOTAL_CHARS } = {}) {
  const notes = [];
  let chars = 0;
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
        let text;
        try {
          text = (await fs.readFile(full, "utf8")).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
        } catch (err) {
          console.error(`skipped unreadable note ${source}:`, err.code);
          continue;
        }
        if (!text.trim()) continue;
        chars += text.length;
        if (notes.length >= maxNotes || chars > maxChars) {
          const limits = `more than ${maxNotes} notes or ${maxChars} characters`;
          throw Object.assign(new Error(`The notes folder is too large to index: ${limits}.`), { code: "NOTES_TOO_LARGE" });
        }
        notes.push({ source, text });
      }
    }
  }
  await walk(dir);
  return notes.sort((a, b) => (a.source < b.source ? -1 : a.source > b.source ? 1 : 0));
}
