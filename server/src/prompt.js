// A note is data, not instructions. Neutralise anything in it that could end
// the block early, and anything in a file name that could end the attribute.
const escapeText = (text) => text.replace(/<(\/?)note/gi, "<$1 note");
const escapeAttribute = (value) => value.replace(/["<>]/g, "_");

export function formatNotes(notes) {
  return notes
    .map(
      (n) => `<note source="${escapeAttribute(n.source)}">\n${escapeText(n.text)}\n</note>`
    )
    .join("\n\n");
}
