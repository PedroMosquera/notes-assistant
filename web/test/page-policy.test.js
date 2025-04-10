import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// The server sends the built page with script-src and style-src 'self' and
// nothing else, so an inline script, style or handler in it would not run.
test("index.html has no inline script, style or event handler", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) assert.match(tag, /\ssrc=/, tag);
  assert.doesNotMatch(html, /<script\b[^>]*>\s*[^<\s]/i);
  assert.doesNotMatch(html, /<style\b/i);
  assert.doesNotMatch(html, /\sstyle=/i);
  assert.doesNotMatch(html, /\son[a-z]+=/i);
});

// Without an icon every page load asks for /favicon.ico and logs a 404. The
// icon is a file of the page's own origin, as img-src 'self' requires.
test("index.html names an icon that ships with the page", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const href = /<link rel="icon"[^>]*href="([^"]+)"/.exec(html)?.[1];
  assert.equal(href, "/favicon.svg");
  assert.match(await readFile(new URL("../public/favicon.svg", import.meta.url), "utf8"), /^<svg /);
});
