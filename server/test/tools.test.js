import { test } from "node:test";
import assert from "node:assert/strict";
import { READ_NOTE, runTool } from "../src/tools.js";

const notes = new Map([["a.md", "alpha"], ["sub/b.md", "beta"]]);
const readNote = (source) => notes.get(source);

test("describes read_note as a function that takes one required source string", () => {
  assert.equal(READ_NOTE.name, "read_note");
  assert.deepEqual(READ_NOTE.parameters.required, ["source"]);
  assert.equal(READ_NOTE.parameters.properties.source.type, "string");
});

test("returns the note as an escaped block and reports which note was read", () => {
  assert.deepEqual(runTool("read_note", '{"source":"sub/b.md"}', readNote), {
    text: '<note source="sub/b.md">\nbeta\n</note>',
    source: "sub/b.md",
  });
});

test("answers a bad call with a short explanation and no source", () => {
  const cases = [
    ["delete_note", '{"source":"a.md"}'],
    ["read_note", "not json"],
    ["read_note", "{}"],
    ["read_note", '{"source":7}'],
    ["read_note", '{"source":"../package.json"}'],
    ["read_note", '{"source":"missing.md"}'],
    ["read_note", "null"],
    ["read_note", undefined],
  ];
  for (const [name, args] of cases) {
    const result = runTool(name, args, readNote);
    assert.equal(result.source, undefined, `${name} ${args}`);
    assert.equal(typeof result.text, "string");
    assert.ok(result.text.length > 0 && result.text.length < 200, `${name} ${args}`);
  }
});

test("cuts a very long note and says so", () => {
  const long = new Map([["big.md", "x".repeat(20000)]]);
  const { text } = runTool("read_note", '{"source":"big.md"}', (s) => long.get(s));
  assert.ok(text.length < 7000);
  assert.match(text, /\[note cut at 6000 characters\]/);
});
