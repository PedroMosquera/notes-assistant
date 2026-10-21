import { replyNote } from "./hints.js";
import { describeCitations } from "./sources.js";

const pad = (n) => String(n).padStart(2, "0");
const localDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// escape lines that would read as h1/h2 headings inside the export
const ATX = /^( {0,3})(#{1,2}(?:\s|$))/;
const UNDERLINE = /^( {0,3})((?:=+|-+)\s*$)/;

function escapeTurnHeadings(text) {
  const lines = text.split("\n");
  return lines
    .map((line, i) => {
      if (ATX.test(line)) return line.replace(ATX, "$1\\$2");
      if (i > 0 && lines[i - 1].trim() !== "" && !UNDERLINE.test(lines[i - 1])) return line.replace(UNDERLINE, "$1\\$2");
      return line;
    })
    .join("\n");
}

export function conversationMarkdown(messages, date) {
  const parts = [`# Notes chat, ${localDay(date)}`];
  for (const m of messages) {
    if (!m.content) continue;
    parts.push(m.role === "user" ? "## You" : "## Assistant", escapeTurnHeadings(m.content));
    if (replyNote(m)) parts.push(`_${replyNote(m)}_`);
    if (m.notice) parts.push(`_${m.notice}_`);
    if (m.sources?.length) parts.push(`Notes checked: ${m.sources.join(", ")}`);
    if (m.citations) parts.push(describeCitations(m.citations));
  }
  return `${parts.join("\n\n")}\n`;
}

export const exportFileName = (date) => `notes-chat-${localDay(date)}.md`;

// revoke later, some browsers read the blob after click() returns
const REVOKE_AFTER_MS = 30_000;

export function downloadMarkdown(text, fileName, env = globalThis) {
  const url = env.URL.createObjectURL(new env.Blob([text], { type: "text/markdown" }));
  const link = env.document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  env.setTimeout(() => env.URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
