import { MAX_MESSAGES, withinServerLimits } from "./limits.js";

export const STORAGE_KEY = "notes-chat.conversation";
const VERSION = 1;
const MAX_RAW_CHARS = 100_000;

const isCitation = (c) =>
  typeof c?.source === "string" && Object.keys(c).every((k) => k === "source" || (k === "section" && typeof c.section === "string"));

function cleanMessage(m) {
  if (!m || (m.role !== "user" && m.role !== "assistant")) return null;
  if (typeof m.content !== "string" || !m.content.trim()) return null;
  if (m.cut !== undefined && m.cut !== "length") return null;
  const hasSources = m.sources !== undefined;
  if (hasSources && (!Array.isArray(m.sources) || !m.sources.every((s) => typeof s === "string"))) return null;
  const hasCitations = m.citations !== undefined;
  if (hasCitations && (!Array.isArray(m.citations) || !m.citations.every(isCitation))) return null;
  return {
    role: m.role,
    content: m.content,
    ...(hasSources && { sources: m.sources }),
    ...(hasCitations && { citations: m.citations }),
    ...(m.cut && { cut: m.cut }),
  };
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

// Returns whether the conversation was stored. Replies cut off by Stop or an
// error are left out. Storage can be disabled or full, and the chat must keep
// working either way. A conversation that cannot be stored also removes the
// older copy, which would otherwise come back shorter than the user left it.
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
