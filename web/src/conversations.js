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
  return { ...state, items: [active, ...state.items.filter((c) => c.id !== active.id)] };
}

// An empty conversation is reused rather than stacking up blank ones.
export function startConversation(state, id, now) {
  if (activeConversation(state).messages.length === 0) return state;
  return { activeId: id, items: [{ id, title: UNTITLED, messages: [], updatedAt: now }, ...state.items] };
}

export function selectConversation(state, id) {
  return state.items.some((c) => c.id === id) ? { ...state, activeId: id } : state;
}

export function deleteConversation(state, id, newId, now) {
  if (!state.items.some((c) => c.id === id)) return state;
  const items = state.items.filter((c) => c.id !== id);
  if (items.length === 0) return emptyState(newId, now);
  return { activeId: state.activeId === id ? items[0].id : state.activeId, items };
}
