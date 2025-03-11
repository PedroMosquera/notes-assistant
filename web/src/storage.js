import { MAX_CONVERSATIONS, MAX_DELETED, mergeLibraries, newConversationId, titleFrom, UNTITLED } from "./conversations.js";
import { MAX_MESSAGES, withinServerLimits } from "./limits.js";

export const STORAGE_KEY = "notes-chat.conversation";
const VERSION = 1;
const MAX_RAW_CHARS = 100_000;
const MAX_NOTICE_CHARS = 300;

const isCitation = (c) =>
  typeof c?.source === "string" && Object.keys(c).every((k) => k === "source" || (k === "section" && typeof c.section === "string"));

function cleanMessage(m) {
  if (!m || (m.role !== "user" && m.role !== "assistant")) return null;
  if (typeof m.content !== "string" || !m.content.trim()) return null;
  if (m.cut !== undefined && m.cut !== "length") return null;
  if (m.notice !== undefined && (typeof m.notice !== "string" || m.notice.length > MAX_NOTICE_CHARS)) return null;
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
    ...(m.notice && { notice: m.notice }),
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

export const LIST_KEY = "notes-chat.conversations";
const LIST_VERSION = 2;
const MAX_LIST_RAW_CHARS = 3_000_000;
const MAX_ID_CHARS = 64;
// A conversation past the server's limits cannot be continued but can still be
// read, so it is kept: a full one plus the reply to its last question.
const MAX_STORED_MESSAGES = MAX_MESSAGES + 1;

// One saved conversation, or null. A bad one is dropped on its own so that
// the others survive. The title is made from the messages, not trusted from
// the file.
function cleanItem(raw) {
  if (typeof raw?.id !== "string" || raw.id.length === 0 || raw.id.length > MAX_ID_CHARS) return null;
  if (!Array.isArray(raw.messages) || raw.messages.length === 0 || raw.messages.length > MAX_STORED_MESSAGES) return null;
  const messages = raw.messages.map(cleanMessage);
  if (messages.includes(null)) return null;
  return { id: raw.id, title: titleFrom(messages), messages, updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0 };
}

const cleanDeleted = (raw) =>
  (Array.isArray(raw) ? raw : [])
    .filter((d) => typeof d?.id === "string" && d.id.length > 0 && d.id.length <= MAX_ID_CHARS && Number.isFinite(d.at))
    .map(({ id, at }) => ({ id, at }))
    .slice(0, MAX_DELETED);

// The saved list as { activeId, items, deleted }, or null when there is none
// that can be read. Storage that cannot be read or parsed reads as nothing saved.
function readList(storage) {
  try {
    const raw = storage.getItem(LIST_KEY);
    if (!raw || raw.length > MAX_LIST_RAW_CHARS) return null;
    const saved = JSON.parse(raw);
    if (saved?.version !== LIST_VERSION || !Array.isArray(saved.items)) return null;
    const seen = new Set();
    const items = saved.items
      .map(cleanItem)
      .filter((c) => c && !seen.has(c.id) && seen.add(c.id))
      .slice(0, MAX_CONVERSATIONS);
    return { activeId: saved.activeId, items, deleted: cleanDeleted(saved.deleted) };
  } catch {
    return null;
  }
}

// The saved conversations as { activeId, items, deleted }, always with an active one.
// Without a list, the single conversation an older version saved becomes the
// first one. newId and now make the conversation that has no saved id.
export function loadConversations(storage, { newId, now }) {
  const fresh = () => ({ id: newId(), title: UNTITLED, messages: [], updatedAt: now });
  const saved = readList(storage);
  if (saved) {
    const { activeId, items, deleted } = saved;
    if (items.some((c) => c.id === activeId)) return { activeId, items, deleted };
    const blank = fresh();
    return { activeId: blank.id, items: [blank, ...items.slice(0, MAX_CONVERSATIONS - 1)], deleted };
  }
  const older = loadConversation(storage);
  const first = older.length > 0 ? { ...fresh(), messages: older, title: titleFrom(older) } : fresh();
  return { activeId: first.id, items: [first], deleted: [] };
}

const isQuotaError = (err) => err?.name === "QuotaExceededError" || err?.code === 22;

// Returns null when nothing was stored, or { dropped, saved }: the ids of the
// conversations left out to make it fit, and the state that was written. The
// list another tab saved is merged in first, so an older copy here never
// overwrites a newer one there and a deletion there holds. A full storage
// drops the oldest conversation that is not active and tries again. Empty
// conversations are not worth keeping, and a list with none and no deletions
// removes the saved one. Replies cut off by Stop or an error are left out.
// Storage can be disabled or refuse, and the chat must keep working either way.
export function saveConversations(storage, local, { newId = newConversationId, now = Date.now() } = {}) {
  const stored = readList(storage);
  const state = stored ? mergeLibraries(local, stored, { newId, now }) : local;
  const items = state.items
    .map((c) => ({ id: c.id, title: c.title, messages: c.messages.filter((m) => !m.partial).map(cleanMessage).filter(Boolean), updatedAt: c.updatedAt }))
    .filter((c) => c.messages.length > 0);
  const deleted = cleanDeleted(state.deleted);
  const dropped = [];
  for (;;) {
    try {
      if (items.length === 0 && deleted.length === 0) storage.removeItem(LIST_KEY);
      else storage.setItem(LIST_KEY, JSON.stringify({ version: LIST_VERSION, activeId: state.activeId, items, deleted }));
      clearConversation(storage);
      return { dropped, saved: { ...state, items: state.items.filter((c) => !dropped.includes(c.id)) } };
    } catch (err) {
      const oldest = isQuotaError(err) ? items.filter((c) => c.id !== state.activeId).sort((a, b) => a.updatedAt - b.updatedAt)[0] : undefined;
      if (!oldest) return null;
      items.splice(items.indexOf(oldest), 1);
      dropped.push(oldest.id);
    }
  }
}
