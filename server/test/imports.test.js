import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

// langchain 0.2 removes the entry points it warns about, so a warning here is
// an import that will break on the next minor version.
test("the server modules load without langchain deprecation warnings", async () => {
  const modules = ["app", "chunks", "embedding-cache", "embeddings", "knowledge", "llm", "retrieval", "tools"];
  const script = `for (const m of ${JSON.stringify(modules)}) await import(\`./src/\${m}.js\`);`;
  const { stdout, stderr } = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script], {
    cwd: new URL("..", import.meta.url),
  });
  assert.doesNotMatch(stdout + stderr, /deprecated/i);
});
