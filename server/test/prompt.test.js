import { test } from "node:test";
import assert from "node:assert/strict";
import { formatNotes } from "../src/prompt.js";

test("wraps each retrieved chunk in a note block that names its source", () => {
  const block = formatNotes([
    { source: "a.md", text: "alpha" },
    { source: "sub/b.md", text: "beta" },
  ]);
  assert.equal(block, '<note source="a.md">\nalpha\n</note>\n\n<note source="sub/b.md">\nbeta\n</note>');
});
