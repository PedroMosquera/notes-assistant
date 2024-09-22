import { replyNote } from "./hints.js";
import { describeCitations } from "./sources.js";

const pad = (n) => String(n).padStart(2, "0");
// The local date, which is the day the user sees, not the UTC one.
const localDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// The export uses level 1 and 2 headings for its title and turns, so a line
// of a message that starts one is escaped. Deeper headings in a reply stay.
const escapeTurnHeadings = (text) => text.replace(/^(#{1,2}\s)/gm, "\\$1");

export function conversationMarkdown(messages, date) {
  const parts = [`# Notes chat, ${localDay(date)}`];
  for (const m of messages) {
    if (!m.content) continue;
    parts.push(m.role === "user" ? "## You" : "## Assistant", escapeTurnHeadings(m.content));
    if (replyNote(m)) parts.push(`_${replyNote(m)}_`);
    if (m.sources?.length) parts.push(`Notes checked: ${m.sources.join(", ")}`);
    if (m.citations) parts.push(describeCitations(m.citations));
  }
  return `${parts.join("\n\n")}\n`;
}

export const exportFileName = (date) => `notes-chat-${localDay(date)}.md`;

// A browser may read the blob some time after click() returns, and a URL
// revoked before that is a failed download, so it is released only later.
const REVOKE_AFTER_MS = 30_000;

export function downloadMarkdown(text, fileName, env = globalThis) {
  const url = env.URL.createObjectURL(new env.Blob([text], { type: "text/markdown" }));
  const link = env.document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  env.setTimeout(() => env.URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
