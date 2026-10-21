import { deleteConversation, mergeLibraries } from "./conversations.js";
import { loadConversations, saveConversations } from "./storage.js";

export function afterStorageEvent(lib, storage, { busy, newId, now }) {
  return mergeLibraries(lib, loadConversations(storage, { newId, now }), { newId, now, keepActive: busy });
}

export function persist(lib, storage, { busy, newId, now }) {
  const result = saveConversations(storage, lib, { newId, now });
  if (!result) return { lib, failed: true };
  const merged = mergeLibraries(lib, result.saved, { newId, now, keepActive: busy });
  return { lib: result.dropped.reduce((l, id) => deleteConversation(l, id, newId(), now), merged), failed: false };
}
