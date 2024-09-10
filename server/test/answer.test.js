import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER_FORMAT, parseAnswer } from "../src/answer.js";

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
