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

test("keeps exactly the first 6000 characters of a note and cuts only past that", () => {
  const read = (text) => runTool("read_note", '{"source":"n.md"}', () => text).text;
  const body = (out) => out.replace(/^<note source="n\.md">\n/, "").replace(/\n<\/note>$/, "");
  assert.equal(body(read("a".repeat(6000))), "a".repeat(6000));
  const cut = body(read("a".repeat(5999) + "bc"));
  assert.equal(cut, `${"a".repeat(5999)}b\n[note cut at 6000 characters]`);
});

test("an empty note is still a note that was read", () => {
  assert.deepEqual(runTool("read_note", '{"source":"empty.md"}', () => ""), {
    text: '<note source="empty.md">\n\n</note>',
    source: "empty.md",
  });
});

test("names the reason a call was refused, without echoing its arguments", () => {
  const reason = (name, args) => runTool(name, args, readNote).reason;
  assert.equal(reason("delete_note", '{"source":"a.md"}'), "unknown tool");
  assert.equal(reason("read_note", "not json"), "arguments are not JSON");
  assert.equal(reason("read_note", '{"source":7}'), "no path");
  assert.equal(reason("read_note", '{"source":"missing.md"}'), "no such note");
  assert.equal(reason("read_note", '{"source":"a.md"}'), undefined);
});
