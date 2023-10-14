export const STORAGE_KEY = "notes-chat.conversation";
const VERSION = 1;
// The server refuses more than 20 messages, 2000 characters each and 12000 in
// total, so a longer conversation could be shown but never continued.
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 2000;
const MAX_TOTAL_CHARS = 12_000;
const MAX_RAW_CHARS = 100_000;

const withinServerLimits = (messages) =>
  messages.length <= MAX_MESSAGES &&
  messages.every((m) => m.content.length <= MAX_MESSAGE_CHARS) &&
  messages.reduce((n, m) => n + m.content.length, 0) <= MAX_TOTAL_CHARS;

function cleanMessage(m) {
  if (!m || (m.role !== "user" && m.role !== "assistant")) return null;
  if (typeof m.content !== "string" || !m.content.trim()) return null;
  if (m.sources === undefined) return { role: m.role, content: m.content };
  if (!Array.isArray(m.sources) || !m.sources.every((s) => typeof s === "string")) return null;
  return { role: m.role, content: m.content, sources: m.sources };
}

// Missing or blocked storage throws inside the try and reads as no conversation.
// The saved text is untrusted: another tab, an old version or the user can
// have changed it. Anything that does not fit the expected shape is dropped
// whole rather than repaired.
export function loadConversation(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw || raw.length > MAX_RAW_CHARS) return [];
    const saved = JSON.parse(raw);
    if (saved?.version !== VERSION || !Array.isArray(saved.messages)) return [];
    if (saved.messages.length > MAX_MESSAGES) return [];
    const messages = saved.messages.map(cleanMessage);
    return messages.includes(null) || !withinServerLimits(messages) ? [] : messages;
  } catch {
    return [];
  }
}

// Replies cut off by Stop or an error are not stored. Returns whether the conversation was stored. Storage can be disabled or full,
// and the chat must keep working either way. A conversation that cannot be
// stored also removes the older copy, which would otherwise come back as a
// shorter conversation than the one the user left.
export function saveConversation(storage, messages) {
  try {
    const clean = messages.filter((m) => !m.partial).map(cleanMessage).filter(Boolean);
    const raw = JSON.stringify({ version: VERSION, messages: clean });
    if (clean.length === 0 || !withinServerLimits(clean) || raw.length > MAX_RAW_CHARS) {
      clearConversation(storage);
      return false;
    }
    storage.setItem(STORAGE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export function clearConversation(storage) {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Blocked storage has nothing saved to remove.
  }
}

// Reading localStorage itself throws when site data is blocked.
export function browserStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
