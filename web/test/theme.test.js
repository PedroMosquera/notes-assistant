import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

function tokens(block) {
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const PAIRS = [
  ["text", "bg"],
  ["text", "assistant-bg"],
  ["muted", "bg"],
  ["muted", "assistant-bg"],
  ["accent", "bg"],
  ["on-accent", "accent"],
  ["error", "bg"],
];

function checkPalette(palette, label, minimum = 4.5) {
  for (const [fg, bg] of PAIRS) {
    assert.ok(palette[fg] && palette[bg], `${label}: --${fg} and --${bg} are defined`);
    assert.ok(contrast(palette[fg], palette[bg]) >= minimum, `${label}: ${fg} on ${bg} is ${contrast(palette[fg], palette[bg]).toFixed(2)}`);
  }
}

test("the light palette keeps text readable on every background it is used on", () => {
  checkPalette(tokens(css.slice(css.indexOf(":root"), css.indexOf("}"))), "light");
});

test("a dark palette for prefers-color-scheme keeps the same names and stays readable", () => {
  const start = css.indexOf("@media (prefers-color-scheme: dark)");
  assert.ok(start !== -1, "no dark color scheme block");
  const light = tokens(css.slice(css.indexOf(":root"), css.indexOf("}")));
  const dark = tokens(css.slice(start, css.indexOf("\n}\n", start)));
  assert.deepEqual(Object.keys(dark).sort(), Object.keys(light).sort());
  checkPalette(dark, "dark");
});

function block(header) {
  const start = css.indexOf(header);
  assert.ok(start !== -1, `no ${header} block`);
  return tokens(css.slice(start, css.indexOf("\n}\n", start)));
}

test("a more contrast setting gives light and dark palettes that reach 7 to 1 on every pair", () => {
  const light = block("@media (prefers-contrast: more) {");
  const dark = block("@media (prefers-contrast: more) and (prefers-color-scheme: dark) {");
  checkPalette(light, "contrast light", 7);
  checkPalette(dark, "contrast dark", 7);
  assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).sort());
  assert.ok(contrast(light.border, light.bg) >= 7, "borders stand out too");
  assert.ok(contrast(dark.border, dark.bg) >= 7, "dark borders stand out too");
});

test("in forced colors the messages keep an outline, since their backgrounds are replaced", () => {
  const start = css.indexOf("@media (forced-colors: active)");
  assert.ok(start !== -1);
  assert.match(css.slice(start, css.indexOf("\n}\n", start)), /\.message[^}]*border:\s*1px solid CanvasText/);
});
