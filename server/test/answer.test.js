import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER_FORMAT, parseAnswer, partialAnswer } from "../src/answer.js";

test("asks for a strict JSON schema with the answer first and every field required", () => {
  assert.equal(ANSWER_FORMAT.type, "json_schema");
  assert.equal(ANSWER_FORMAT.json_schema.strict, true);
  const { schema } = ANSWER_FORMAT.json_schema;
  assert.deepEqual(Object.keys(schema.properties), ["answer", "citations"]);
  assert.deepEqual(schema.required, ["answer", "citations"]);
  assert.equal(schema.additionalProperties, false);
  const item = schema.properties.citations.items;
  assert.deepEqual(item.required, Object.keys(item.properties));
  assert.equal(item.additionalProperties, false);
});

test("reads the answer and its citations", () => {
  const text = JSON.stringify({
    answer: "On Tuesday.",
    citations: [{ source: "lisbon-trip.md", section: "Flights" }, { source: "reading.md", section: null }],
  });
  assert.deepEqual(parseAnswer(text), {
    answer: "On Tuesday.",
    citations: [{ source: "lisbon-trip.md", section: "Flights" }, { source: "reading.md", section: null }],
  });
});

test("gives no citations for text that is not a whole answer object", () => {
  for (const text of ['{"answer":"On Tues', "", "null", "[]", '"text"', '{"answer":"x"}', '{"answer":"x","citations":{}}']) {
    assert.deepEqual(parseAnswer(text).citations, [], text);
  }
});

test("leaves out citations of the wrong shape and keeps the rest", () => {
  const text = JSON.stringify({
    answer: "x",
    citations: [null, "a.md", { source: 7 }, { source: "b.md", section: 3 }, { source: "c.md", section: "S" }, { source: "d.md" }],
  });
  assert.deepEqual(parseAnswer(text).citations, [
    { source: "b.md", section: null },
    { source: "c.md", section: "S" },
    { source: "d.md", section: null },
  ]);
});

const tricky = 'Say "hi"\\there\n\tline two, caf\u00e9, \u{1F600} and / slash';

test("reads the answer out of JSON that is still arriving, never more than has fully arrived", () => {
  const json = JSON.stringify({ answer: tricky, citations: [{ source: "a.md", section: null }] });
  let shown = "";
  for (let end = 0; end <= json.length; end += 1) {
    const text = partialAnswer(json.slice(0, end));
    assert.ok(text.startsWith(shown), `shrank at ${end}`);
    assert.ok(tricky.startsWith(text), `not a prefix at ${end}: ${JSON.stringify(text)}`);
    shown = text;
  }
  assert.equal(shown, tricky);
});

test("holds back an escape or a surrogate pair until all of it has arrived", () => {
  assert.equal(partialAnswer('{"answer":"a\\'), "a");
  assert.equal(partialAnswer('{"answer":"a\\u00'), "a");
  assert.equal(partialAnswer('{"answer":"a\\u00e9'), "a\u00e9");
  assert.equal(partialAnswer('{"answer":"a\\ud83d'), "a");
  assert.equal(partialAnswer('{"answer":"a\\ud83d\\ude00'), "a\u{1F600}");
});

test("finds the answer key at the top level only, wherever it is and with spaces around it", () => {
  assert.equal(partialAnswer('{ "citations" : [ {"answer":"no","source":"answer"} ] , "answer" : "yes" }'), "yes");
  assert.equal(partialAnswer('{"citations":[{"source":"x"}],"answer":"ye'), "ye");
  assert.equal(partialAnswer('{"note":"\\"answer\\": \\"no\\"","answer":"yes"}'), "yes");
  assert.equal(partialAnswer('{"note":"\\"","answer":"yes"}'), "yes");
  assert.equal(partialAnswer('{"note":"[{","answer":"yes"}'), "yes");
});

test("has no text for an answer field that is not a string", () => {
  assert.equal(partialAnswer('{"answer":null,"citations":[]}'), "");
});

test("has no text before the answer has started", () => {
  for (const json of ["", "{", '{"', '{"answer', '{"answer"', '{"answer":', '{"answer": ', '{"citations":[']) {
    assert.equal(partialAnswer(json), "", json);
  }
});
