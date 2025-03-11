export const MAX_CONVERSATIONS = 20;
// Characters of message text across all conversations. The browser keeps a few
// megabytes per site in all, and it is not the only thing there.
export const MAX_STORED_CHARS = 1_000_000;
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

// The saved conversations, newest first, as { activeId, items: [{ id, title,
// messages, updatedAt }] }. The reducers take the new id and the time from the
// caller so they stay pure.
export const emptyState = (id, now) => ({ activeId: id, items: [{ id, title: UNTITLED, messages: [], updatedAt: now }] });

export const activeConversation = (state) => state.items.find((c) => c.id === state.activeId);

// Replaces the messages of the active conversation. It is titled after its
// first question and moves to the front.
export function setMessages(state, messages, now) {
  const active = { ...activeConversation(state), messages, title: titleFrom(messages), updatedAt: now };
  return bound({ ...state, items: [active, ...state.items.filter((c) => c.id !== active.id)] });
}

// An empty conversation is reused rather than stacking up blank ones.
export function startConversation(state, id, now) {
  if (activeConversation(state).messages.length === 0) return state;
  return bound({ ...state, activeId: id, items: [{ id, title: UNTITLED, messages: [], updatedAt: now }, ...state.items] });
}

export function selectConversation(state, id) {
  return state.items.some((c) => c.id === id) ? bound({ ...state, activeId: id }) : state;
}

export const MAX_DELETED = 100;

// A deleted conversation is remembered as { id, at }, newest first, so that a
// tab that still has it does not save it back.
export function deleteConversation(state, id, newId, now) {
  if (!state.items.some((c) => c.id === id)) return state;
  const deleted = [{ id, at: now }, ...(state.deleted ?? []).filter((d) => d.id !== id)].slice(0, MAX_DELETED);
  const items = state.items.filter((c) => c.id !== id);
  if (items.length === 0) return { ...emptyState(newId, now), deleted };
  return { activeId: state.activeId === id ? items[0].id : state.activeId, items, deleted };
}

const textSize = (c) => c.messages.reduce((n, m) => n + m.content.length, 0);

// Drops empty conversations that are not active, then the oldest ones until
// there are few enough and they are small enough. The active one always stays.
function bound(state) {
  const items = state.items.filter((c) => c.id === state.activeId || c.messages.length > 0);
  let total = items.reduce((n, c) => n + textSize(c), 0);
  for (let i = items.length - 1; i >= 0 && (items.length > MAX_CONVERSATIONS || total > MAX_STORED_CHARS); i -= 1) {
    if (items[i].id === state.activeId) continue;
    total -= textSize(items[i]);
    items.splice(i, 1);
  }
  return { ...state, items };
}

// randomUUID exists only on secure pages, and localhost is the one this app
// runs on, but a page opened some other way must not fail for it.
export const newConversationId = () => globalThis.crypto?.randomUUID?.() ?? `c${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

// Joins this tab's conversations with the ones another tab saved. Each one
// comes from whichever side changed it last (a tie keeps this tab's), and one
// deleted on either side after its last change is left out. keepActive leaves
// the open conversation exactly as it is, for while a reply arrives in it.
// When nothing changes, the same state is returned.
export function mergeLibraries(mine, theirs, { newId, now, keepActive = false }) {
  const deletedAt = new Map();
  for (const d of [...(mine.deleted ?? []), ...(theirs.deleted ?? [])]) deletedAt.set(d.id, Math.max(deletedAt.get(d.id) ?? -Infinity, d.at));
  const deleted = [...deletedAt].map(([id, at]) => ({ id, at })).sort((a, b) => b.at - a.at).slice(0, MAX_DELETED);
  const newest = new Map();
  for (const c of [...mine.items, ...theirs.items]) if (!newest.has(c.id) || c.updatedAt > newest.get(c.id).updatedAt) newest.set(c.id, c);
  const own = activeConversation(mine);
  if (keepActive) newest.set(own.id, own);
  const items = [...newest.values()].filter((c) => (keepActive && c.id === own.id) || !(c.updatedAt <= (deletedAt.get(c.id) ?? -Infinity)));
  let activeId = mine.activeId;
  if (!items.some((c) => c.id === activeId)) {
    activeId = newId();
    items.push({ id: activeId, title: UNTITLED, messages: [], updatedAt: now });
  }
  const next = bound({ activeId, items: items.sort((a, b) => b.updatedAt - a.updatedAt), deleted });
  return JSON.stringify(next) === JSON.stringify(mine) ? mine : next;
}
