export const MAX_MESSAGES = 20;
export const MAX_MESSAGE_CHARS = 2000;
const MAX_REPLY_CHARS = 4000;
export const MAX_TOTAL_CHARS = 12_000;

export const withinServerLimits = (messages) =>
  messages.length <= MAX_MESSAGES &&
  messages.every((m) => m.content.length <= (m.role === "assistant" ? MAX_REPLY_CHARS : MAX_MESSAGE_CHARS)) &&
  messages.reduce((n, m) => n + m.content.length, 0) <= MAX_TOTAL_CHARS;

export function limitNotice(messages, draft) {
  const next = [...messages, { role: "user", content: draft }];
  if (!withinServerLimits(next)) return "This conversation is at its limit. Start a new conversation to keep going.";
  const used = messages.reduce((n, m) => n + m.content.length, 0);
  if (messages.length >= MAX_MESSAGES - 3 || MAX_TOTAL_CHARS - used - draft.length < MAX_MESSAGE_CHARS) {
    return "This conversation is almost at its limit. A new conversation starts fresh.";
  }
  return null;
}
