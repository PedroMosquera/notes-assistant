export function formatNotes(notes) {
  return notes
    .map((n) => `<note source="${n.source}">\n${n.text}\n</note>`)
    .join("\n\n");
}
