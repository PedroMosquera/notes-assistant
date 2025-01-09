import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent } from "../src/reply.js";

const empty = { role: "assistant", content: "" };

test("adds each token to the reply text", () => {
  const one = applyEvent(empty, { event: "token", data: { token: "Fri" } });
  assert.deepEqual(applyEvent(one, { event: "token", data: { token: "day" } }), { role: "assistant", content: "Friday" });
  assert.deepEqual(empty, { role: "assistant", content: "" }, "the old message is left as it was");
});

test("keeps the notes checked and adds a note that was read to them once", () => {
  const checked = applyEvent(empty, { event: "sources", data: { sources: ["a.md"] } });
  const reading = applyEvent(checked, { event: "reading", data: { source: "b.md" } });
  assert.deepEqual(reading, { role: "assistant", content: "", sources: ["a.md", "b.md"], reading: "b.md" });
  assert.deepEqual(applyEvent(reading, { event: "reading", data: { source: "a.md" } }).sources, ["a.md", "b.md"]);
});

test("marks a reply cut at the length limit and leaves a plain done alone", () => {
  assert.equal(applyEvent(empty, { event: "done", data: { cut: "length" } }).cut, "length");
  assert.equal(applyEvent(empty, { event: "done", data: {} }), empty);
});

test("ignores events it does not know", () => {
  assert.equal(applyEvent(empty, { event: "ping", data: {} }), empty);
});

test("keeps the citations the server verified for the reply", () => {
  const cited = applyEvent(empty, { event: "citations", data: { citations: [{ source: "a.md", section: "S" }] } });
  assert.deepEqual(cited.citations, [{ source: "a.md", section: "S" }]);
  assert.deepEqual(applyEvent(empty, { event: "citations", data: { citations: [] } }).citations, []);
});

test("keeps the notice that the notes were not used for this reply", () => {
  const noticed = applyEvent(empty, { event: "notice", data: { code: "notes_search_failed", notice: "No notes this time." } });
  assert.deepEqual(noticed, { role: "assistant", content: "", notice: "No notes this time." });
  assert.equal(applyEvent(empty, { event: "notice", data: {} }), empty);
  assert.equal(applyEvent(empty, { event: "notice", data: { notice: 7 } }), empty);
});
