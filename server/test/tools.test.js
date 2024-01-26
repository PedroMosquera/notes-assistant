import { test } from "node:test";
import assert from "node:assert/strict";
import { READ_NOTE, readNoteCall } from "../src/tools.js";

const notes = new Map([["a.md", "alpha"], ["sub/b.md", "beta"]]);
const readNote = (source) => notes.get(source);

test("describes read_note as a function that takes one required source string", () => {
  assert.equal(READ_NOTE.name, "read_note");
  assert.deepEqual(READ_NOTE.parameters.required, ["source"]);
  assert.equal(READ_NOTE.parameters.properties.source.type, "string");
});

test("returns the note as an escaped block and reports which note was read", () => {
  assert.deepEqual(readNoteCall('{"source":"sub/b.md"}', readNote), {
    text: '<note source="sub/b.md">\nbeta\n</note>',
    source: "sub/b.md",
  });
});

test("answers a bad call with a short explanation and no source", () => {
  const cases = [
    "not json",
    "{}",
    '{"source":7}',
    '{"source":"../package.json"}',
    '{"source":"missing.md"}',
    "null",
    undefined,
  ];
  for (const args of cases) {
    const result = readNoteCall(args, readNote);
    assert.equal(result.source, undefined, `${args}`);
    assert.equal(typeof result.text, "string");
    assert.ok(result.text.length > 0 && result.text.length < 200, `${args}`);
  }
});

test("cuts a very long note and says so", () => {
  const long = new Map([["big.md", "x".repeat(20000)]]);
  const { text } = readNoteCall('{"source":"big.md"}', (s) => long.get(s));
  assert.ok(text.length < 7000);
  assert.match(text, /\[note cut at 6000 characters\]/);
});

test("keeps exactly the first 6000 characters of a note and cuts only past that", () => {
  const read = (text) => readNoteCall('{"source":"n.md"}', () => text).text;
  const body = (out) => out.replace(/^<note source="n\.md">\n/, "").replace(/\n<\/note>$/, "");
  assert.equal(body(read("a".repeat(6000))), "a".repeat(6000));
  const cut = body(read("a".repeat(5999) + "bc"));
  assert.equal(cut, `${"a".repeat(5999)}b\n[note cut at 6000 characters]`);
});

test("an empty note is still a note that was read", () => {
  assert.deepEqual(readNoteCall('{"source":"empty.md"}', () => ""), {
    text: '<note source="empty.md">\n\n</note>',
    source: "empty.md",
  });
});

test("names the reason a call was refused, without echoing its arguments", () => {
  const reason = (args) => readNoteCall(args, readNote).reason;
  assert.equal(reason("not json"), "arguments are not JSON");
  assert.equal(reason('{"source":7}'), "no path");
  assert.equal(reason('{"source":"missing.md"}'), "no such note");
  assert.equal(reason('{"source":"a.md"}'), undefined);
});
