import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("index.html has no inline script, style or event handler", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) assert.match(tag, /\ssrc=/, tag);
  assert.doesNotMatch(html, /<script\b[^>]*>\s*[^<\s]/i);
  assert.doesNotMatch(html, /<style\b/i);
  assert.doesNotMatch(html, /\sstyle=/i);
  assert.doesNotMatch(html, /\son[a-z]+=/i);
});

test("index.html names an icon that ships with the page", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const href = /<link rel="icon"[^>]*href="([^"]+)"/.exec(html)?.[1];
  assert.equal(href, "/favicon.svg");
  assert.match(await readFile(new URL("../public/favicon.svg", import.meta.url), "utf8"), /^<svg /);
});
