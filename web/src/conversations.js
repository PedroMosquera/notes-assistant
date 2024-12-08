export const UNTITLED = "New conversation";
const MAX_TITLE = 40;

// The first question, on one line and cut at a word. Whole characters are
// counted by code point, so an emoji is not split.
export function titleFrom(messages) {
  const first = messages.find((m) => m.role === "user" && m.content.trim());
  if (!first) return UNTITLED;
  const chars = [...first.content.trim().replace(/\s+/g, " ")];
  if (chars.length <= MAX_TITLE) return chars.join("");
  const head = chars.slice(0, MAX_TITLE - 3).join("");
  const atWord = chars[MAX_TITLE - 3] === " " ? head.length : head.lastIndexOf(" ");
  return `${atWord > 0 ? head.slice(0, atWord) : head}...`;
}
