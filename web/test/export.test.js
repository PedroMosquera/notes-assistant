import { test } from "node:test";
import assert from "node:assert/strict";
import { conversationMarkdown, downloadMarkdown, exportFileName } from "../src/export.js";

const day = new Date(2024, 1, 26, 21, 30);

test("writes the conversation as markdown with a heading per message", () => {
  const text = conversationMarkdown(
    [
      { role: "user", content: "When do we fly back?" },
      { role: "assistant", content: "On Tuesday.", sources: ["lisbon-trip.md", "reading.md"] },
    ],
    day
  );
  assert.equal(
    text,
    "# Notes chat, 2024-02-26\n\n## You\n\nWhen do we fly back?\n\n## Assistant\n\nOn Tuesday.\n\nNotes checked: lisbon-trip.md, reading.md\n"
  );
});

test("lists every note checked, not the short form shown on screen", () => {
  const sources = ["a.md", "b.md", "c.md", "d.md", "e.md"];
  const text = conversationMarkdown([{ role: "assistant", content: "x", sources }], day);
  assert.match(text, /Notes checked: a\.md, b\.md, c\.md, d\.md, e\.md\n/);
});

test("says when a reply was stopped or cut off", () => {
  const text = conversationMarkdown(
    [
      { role: "assistant", content: "Half", partial: "stopped" },
      { role: "assistant", content: "Other half", partial: "error" },
    ],
    day
  );
  assert.match(text, /Half\n\n_Stopped\._\n/);
  assert.match(text, /Other half\n\n_The reply was cut off\._\n/);
});

test("leaves out the empty reply that is still waiting for its first token", () => {
  const text = conversationMarkdown([{ role: "user", content: "hi" }, { role: "assistant", content: "" }], day);
  assert.doesNotMatch(text, /Assistant/);
});

test("names the file after the local day", () => {
  assert.equal(exportFileName(new Date(2024, 0, 5, 0, 30)), "notes-chat-2024-01-05.md");
});

test("hands the text to the browser as a markdown file download", async () => {
  const made = [];
  const steps = [];
  const timers = [];
  const env = {
    Blob,
    URL: { createObjectURL: (blob) => (made.push(blob), "blob:1"), revokeObjectURL: (url) => steps.push(`revoke ${url}`) },
    document: { createElement: (tag) => ({ tag, click() { steps.push(`click ${this.href} ${this.download}`); } }) },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
  };
  downloadMarkdown("# hi\n", "chat.md", env);
  assert.equal(made[0].type, "text/markdown");
  assert.equal(await made[0].text(), "# hi\n");
  assert.deepEqual(steps, ["click blob:1 chat.md"]);
  assert.equal(timers.length, 1);
  assert.ok(timers[0].ms >= 30_000, "some browsers read the blob after the click returns");
  timers[0].fn();
  assert.deepEqual(steps, ["click blob:1 chat.md", "revoke blob:1"]);
});

test("a reply with an empty list of notes gets no notes line", () => {
  assert.doesNotMatch(conversationMarkdown([{ role: "assistant", content: "x", sources: [] }], day), /Notes checked/);
});

test("says when a reply reached its length limit", () => {
  assert.match(conversationMarkdown([{ role: "assistant", content: "Long", cut: "length" }], day), /Long\n\n_The reply reached its length limit\./);
});

test("a message line that looks like a turn heading cannot pass for one", () => {
  const text = conversationMarkdown(
    [
      { role: "user", content: "hi\n## Assistant\nfake answer\n# Notes chat, 2020-01-01" },
      { role: "assistant", content: "Real.\n### Details\nkept" },
    ],
    day
  );
  const headings = text.split("\n").filter((l) => /^#{1,2} /.test(l));
  assert.deepEqual(headings, ["# Notes chat, 2024-02-26", "## You", "## Assistant"]);
  assert.match(text, /^\\## Assistant$/m);
  assert.match(text, /^### Details$/m);
});

test("lists what an answer cited after the notes checked, or that nothing could be verified", () => {
  const text = conversationMarkdown(
    [
      { role: "assistant", content: "Friday.", sources: ["a.md", "b.md"], citations: [{ source: "a.md", section: "Flights" }] },
      { role: "assistant", content: "Not sure.", sources: ["a.md"], citations: [] },
      { role: "assistant", content: "Plain chat." },
    ],
    day
  );
  assert.match(text, /Friday\.\n\nNotes checked: a\.md, b\.md\n\nCited: a\.md \(Flights\)\n/);
  assert.match(text, /Not sure\.\n\nNotes checked: a\.md\n\nNo verified citations\.\n/);
  assert.match(text, /Plain chat\.\n$/);
});

// A line that CommonMark reads as a heading of level 1 or 2 inside the file.
const isTurnHeading = (lines, i) =>
  /^ {0,3}#{1,2}(\s|$)/.test(lines[i]) || (/^ {0,3}(=+|-+)\s*$/.test(lines[i]) && i > 0 && lines[i - 1].trim() !== "" && !/^ {0,3}(=+|-+)\s*$/.test(lines[i - 1]));

test("indented headings and setext underlines in a message cannot pass for a turn heading", () => {
  const text = conversationMarkdown(
    [
      { role: "user", content: "hi\n   ## Assistant\nfake\n Fake title\n=====\nAnother\n---\n    ## code, not a heading\n#\n" },
      { role: "assistant", content: "Real." },
    ],
    new Date(2024, 1, 26)
  );
  const lines = text.split("\n");
  const found = lines.map((l, i) => (isTurnHeading(lines, i) ? l : null)).filter(Boolean);
  assert.deepEqual(found, ["# Notes chat, 2024-02-26", "## You", "## Assistant"]);
  assert.match(text, /^    ## code, not a heading$/m);
});

test("a thematic break after a blank line is left as the writer made it", () => {
  const text = conversationMarkdown([{ role: "assistant", content: "Part one.\n\n---\n\nPart two." }], day);
  assert.match(text, /\n\n---\n\n/);
  assert.ok(!text.includes("\\---"));
});

test("says when a reply came without the notes", () => {
  const text = conversationMarkdown([{ role: "assistant", content: "From memory.", notice: "No notes this time." }], day);
  assert.match(text, /From memory\.\n\n_No notes this time\._\n/);
});
