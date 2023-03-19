const ROLES = new Set(["user", "assistant"]);

// Returns { messages } with only role and trimmed content kept, or { error }.
// The system prompt is the server's, so a client cannot supply a system role.
export function parseMessages(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return { error: "Messages are required." };
  }
  const messages = [];
  for (const m of input) {
    if (
      !m ||
      !ROLES.has(m.role) ||
      typeof m.content !== "string" ||
      !m.content.trim()
    ) {
      return { error: "Each message needs a user or assistant role and text." };
    }
    messages.push({ role: m.role, content: m.content.trim() });
  }
  if (messages[messages.length - 1].role !== "user") {
    return { error: "The last message must be from the user." };
  }
  return { messages };
}
