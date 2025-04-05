import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import http from "node:http";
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

const PAGE_POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// The page talks to its own origin only, and has no inline script or style,
// so injected markup cannot run.
test("the page has a strict content security policy and is checked again on each load", async () => {
  const webDir = await builtWeb();
  await withApp({ webDir }, async (get) => {
    const page = await get("/");
    await page.text();
    assert.equal(page.headers.get("content-security-policy"), PAGE_POLICY);
    assert.equal(page.headers.get("cache-control"), "no-cache");
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");
    const notes = await get("/api/notes");
    await notes.text();
    assert.equal(notes.headers.get("content-security-policy"), "default-src 'none'; frame-ancestors 'none'");
    assert.equal(notes.headers.get("cache-control"), "no-store");
  });
});

test("hashed assets may be kept by the browser for good, since a change gets a new name", async () => {
  const webDir = await builtWeb();
  await writeFile(path.join(webDir, "robots.txt"), "User-agent: *");
  await writeFile(path.join(webDir, "assets-list.txt"), "not hashed");
  await withApp({ webDir }, async (get) => {
    const script = await get("/assets/index-abc123.js");
    await script.text();
    assert.equal(script.headers.get("cache-control"), "public, max-age=31536000, immutable");
    for (const p of ["/robots.txt", "/assets-list.txt"]) {
      const other = await get(p);
      await other.text();
      assert.equal(other.headers.get("cache-control"), "no-cache", p);
    }
  });
});

test("API paths are never answered from the web folder, and an unknown one is a JSON 404", async () => {
  const webDir = await builtWeb();
  await mkdir(path.join(webDir, "api"));
  await writeFile(path.join(webDir, "api", "notes"), "a file, not the API");
  await writeFile(path.join(webDir, "api", "other.txt"), "a file, not the API");
  await withApp({ webDir }, async (get) => {
    assert.deepEqual(await (await get("/api/notes")).json(), { noteCount: 0, state: "off", refreshing: false });
    for (const p of ["/api/other.txt", "/api/nope", "/api"]) {
      const res = await get(p);
      assert.deepEqual([res.status, (await res.json()).code], [404, "not_found"], p);
    }
  });
  await withApp({}, async (get) => {
    const res = await get("/api/nope", { method: "POST" });
    assert.deepEqual([res.status, (await res.json()).code], [404, "not_found"]);
  });
});

// fetch would clean up ".." before sending, so these go out as written.
const rawGet = (port, p) =>
  new Promise((resolve, reject) => {
    http.get({ port, path: p, headers: { Host: "localhost" } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, body }));
    }).on("error", reject);
  });

test("no path reaches a file outside the web folder or a hidden file in it", async () => {
  const webDir = await builtWeb();
  await writeFile(path.join(path.dirname(webDir), `${path.basename(webDir)}-secret.txt`), "SECRET-OUTSIDE");
  await writeFile(path.join(webDir, ".env"), "OPENAI_API_KEY=SECRET-INSIDE");
  await writeFile(path.join(webDir, "assets", ".hidden"), "SECRET-INSIDE");
  const server = createApp({ stream: async () => ({}), webDir }).listen(0);
  const { port } = server.address();
  const outside = `${path.basename(webDir)}-secret.txt`;
  try {
    for (const p of [`/../${outside}`, `/%2e%2e/${outside}`, `/assets/..%2f..%2f${outside}`, `/..%5c${outside}`, `/%2e%2e%2f${outside}`, "/.env", "/%2eenv", "/assets/.hidden", "/assets/../.env"]) {
      const res = await rawGet(port, p);
      assert.ok(!res.body.includes("SECRET"), `${p} answered ${res.status} with the file`);
      assert.notEqual(res.status, 200, p);
    }
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

// The page shows a first-run hint from this. It is only ever a yes or no:
// the server is never asked for the key itself.
test("GET /api/setup says whether the server has an OpenAI key, and nothing more", async () => {
  await withApp({ keySet: false }, async (get) => {
    assert.deepEqual(await (await get("/api/setup")).json(), { key: false });
  });
  await withApp({ keySet: true }, async (get) => {
    const res = await get("/api/setup");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), { key: true });
  });
  await withApp({}, async (get) => {
    assert.deepEqual(await (await get("/api/setup")).json(), { key: false });
  });
});
