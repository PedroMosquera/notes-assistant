import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../src/app.js";

// A built web app as vite build leaves it: index.html and hashed assets.
async function builtWeb() {
  const dir = await mkdtemp(path.join(tmpdir(), "web-"));
  await mkdir(path.join(dir, "assets"));
  await writeFile(path.join(dir, "index.html"), '<!doctype html><title>Notes chat</title><script type="module" src="/assets/index-abc123.js"></script>');
  await writeFile(path.join(dir, "assets", "index-abc123.js"), "console.log('app')");
  return dir;
}

async function withApp(options, fn) {
  const server = createApp({ stream: async () => ({}), ...options }).listen(0);
  const base = `http://localhost:${server.address().port}`;
  try {
    await fn((p, init) => fetch(base + p, init));
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test("with a built web app the server serves its page and its assets", async () => {
  const webDir = await builtWeb();
  await withApp({ webDir }, async (get) => {
    const page = await get("/");
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /^text\/html/);
    assert.match(await page.text(), /<title>Notes chat<\/title>/);
    const script = await get("/assets/index-abc123.js");
    assert.equal(script.status, 200);
    assert.match(script.headers.get("content-type"), /javascript/);
    assert.equal(await script.text(), "console.log('app')");
  });
});

test("without a web app the server answers no page", async () => {
  await withApp({}, async (get) => {
    const res = await get("/");
    assert.equal(res.status, 404);
    await res.text();
  });
});
