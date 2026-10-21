export const MAX_CONVERSATIONS = 20;
export const MAX_STORED_CHARS = 1_000_000;
export const UNTITLED = "New conversation";
const MAX_TITLE = 40;

export function titleFrom(messages) {
  const first = messages.find((m) => m.role === "user" && m.content.trim());
  if (!first) return UNTITLED;
  const chars = [...first.content.trim().replace(/\s+/g, " ")];
  if (chars.length <= MAX_TITLE) return chars.join("");
  const head = chars.slice(0, MAX_TITLE - 3).join("");
  const atWord = chars[MAX_TITLE - 3] === " " ? head.length : head.lastIndexOf(" ");
  return `${atWord > 0 ? head.slice(0, atWord) : head}...`;
}

export const emptyState = (id, now) => ({ activeId: id, items: [{ id, title: UNTITLED, messages: [], updatedAt: now }] });

export const activeConversation = (state) => state.items.find((c) => c.id === state.activeId);

export function setMessages(state, messages, now) {
  const active = { ...activeConversation(state), messages, title: titleFrom(messages), updatedAt: now };
  return bound({ ...state, items: [active, ...state.items.filter((c) => c.id !== active.id)] });
}

export function startConversation(state, id, now) {
  if (activeConversation(state).messages.length === 0) return state;
  return bound({ ...state, activeId: id, items: [{ id, title: UNTITLED, messages: [], updatedAt: now }, ...state.items] });
}

export function selectConversation(state, id) {
  return state.items.some((c) => c.id === id) ? bound({ ...state, activeId: id }) : state;
}

export const MAX_DELETED = 100;

export function deleteConversation(state, id, newId, now) {
  if (!state.items.some((c) => c.id === id)) return state;
  const deleted = [{ id, at: now }, ...(state.deleted ?? []).filter((d) => d.id !== id)].slice(0, MAX_DELETED);
  const items = state.items.filter((c) => c.id !== id);
  if (items.length === 0) return { ...emptyState(newId, now), deleted };
  return { activeId: state.activeId === id ? items[0].id : state.activeId, items, deleted };
}

const textSize = (c) => c.messages.reduce((n, m) => n + m.content.length, 0);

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

// randomUUID only exists on secure pages
export const newConversationId = () => globalThis.crypto?.randomUUID?.() ?? `c${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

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
