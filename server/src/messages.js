const ROLES = new Set(["user", "assistant"]);
const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 2000;
// A reply of 512 tokens is often more than 2000 characters.
const MAX_REPLY_LENGTH = 4000;
const MAX_TOTAL_LENGTH = 12000;

// Returns { messages } with only role and trimmed content kept, or { error }.
// The system prompt is the server's, so a client cannot supply a system role.
export function parseMessages(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return { error: "Messages are required." };
  }
  if (input.length > MAX_MESSAGES) {
    return { error: "The conversation is too long." };
  }
  const messages = [];
  let total = 0;
  for (const m of input) {
    if (
      !m ||
      !ROLES.has(m.role) ||
      typeof m.content !== "string" ||
      !m.content.trim()
    ) {
      return { error: "Each message needs a user or assistant role and text." };
    }
    const content = m.content.trim();
    total += content.length;
    if (content.length > (m.role === "assistant" ? MAX_REPLY_LENGTH : MAX_MESSAGE_LENGTH) || total > MAX_TOTAL_LENGTH) {
      return { error: "The conversation is too long." };
    }
    messages.push({ role: m.role, content });
  }
  if (messages[messages.length - 1].role !== "user") {
    return { error: "The last message must be from the user." };
  }
  return { messages };
}
