import { deleteConversation, mergeLibraries } from "./conversations.js";
import { loadConversations, saveConversations } from "./storage.js";

// A tab's conversations and the browser storage the tabs share. busy is true
// while a reply arrives in the open conversation, or after it failed, and
// leaves that conversation as this tab has it. The other tabs' changes are
// taken in whatever the tab is doing.

export function afterStorageEvent(lib, storage, { busy, newId, now }) {
  return mergeLibraries(lib, loadConversations(storage, { newId, now }), { newId, now, keepActive: busy });
}

// Saves the tab's conversations and returns { lib, failed }: lib is what the
// tab has once the stored list is taken in, without the conversations the
// storage had no room for.
export function persist(lib, storage, { busy, newId, now }) {
  const result = saveConversations(storage, lib, { newId, now });
  if (!result) return { lib, failed: true };
  const merged = mergeLibraries(lib, result.saved, { newId, now, keepActive: busy });
  return { lib: result.dropped.reduce((l, id) => deleteConversation(l, id, newId(), now), merged), failed: false };
}
