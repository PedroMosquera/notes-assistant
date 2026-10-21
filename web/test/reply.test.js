import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent, applyToLast, endReply, retryHistory } from "../src/reply.js";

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

const q = { role: "user", content: "when?" };

test("an event only changes the last message", () => {
  const list = [q, empty];
  const next = applyToLast(list, { event: "token", data: { token: "Fri" } });
  assert.deepEqual(next, [q, { role: "assistant", content: "Fri" }]);
  assert.equal(next[0], q);
  assert.deepEqual(list, [q, empty], "the old list is left as it was");
});

test("an event with no change returns the same list", () => {
  const list = [q, empty];
  assert.equal(applyToLast(list, { event: "ping", data: {} }), list);
  assert.equal(applyToLast(list, { event: "done", data: {} }), list);
});

test("a reply that ended early keeps its text and is marked", () => {
  const list = [q, { role: "assistant", content: "Fri" }];
  assert.deepEqual(endReply(list, [q], "stopped"), [q, { role: "assistant", content: "Fri", partial: "stopped" }]);
  assert.deepEqual(endReply(list, [q], "error")[1].partial, "error");
});

test("a reply that ended with no text is dropped", () => {
  const history = [q];
  assert.equal(endReply([q, empty], history, "stopped"), history);
  assert.equal(endReply([q, empty], history, "error"), history);
});

test("a retry sends the conversation without the replies that were cut off", () => {
  const cut = { role: "assistant", content: "half", partial: "error" };
  assert.deepEqual(retryHistory([q, cut]), [q]);
  assert.deepEqual(retryHistory([q, { role: "assistant", content: "whole" }]), [q, { role: "assistant", content: "whole" }]);
});
