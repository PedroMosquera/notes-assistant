import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

function declarations(selector, source = css) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = [...source.matchAll(new RegExp(`(?:^|[}{;/]|\\*/)\\s*(?:[^{}]*,\\s*)?${escaped}\\s*(?:,[^{}]*)?\\{([^}]*)\\}`, "g"))];
  return found.map((m) => m[1]).join("\n");
}

test("the header and buttons wrap on a narrow screen", () => {
  assert.match(declarations(".bar"), /flex-wrap:\s*wrap/);
  assert.match(declarations(".actions"), /flex-wrap:\s*wrap/);
});

test("the picker can shrink below its longest title", () => {
  assert.match(declarations(".switcher select"), /min-width:\s*0/);
});

test("a message wraps a long unbroken name", () => {
  assert.match(declarations(".message"), /overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(declarations(".sources") + declarations(".cited"), /overflow-wrap:\s*normal|white-space:\s*nowrap/);
});

test("printing hides buttons, picker and form", () => {
  const print = css.slice(css.indexOf("@media print"));
  for (const selector of [".ask", ".link", ".switcher"]) assert.match(print, new RegExp(`${selector.replace(".", "\\.")}[,\\s{]`), selector);
  assert.match(declarations(".switcher", print), /display:\s*none/);
});
