import { addSource } from "./sources.js";

// The streaming reply after one server event. An event that changes nothing
// returns the same object, so the page does not render again for it.
export function applyEvent(message, { event, data }) {
  if (event === "token") return { ...message, content: message.content + data.token };
  if (event === "sources") return { ...message, sources: data.sources };
  if (event === "reading") return { ...message, reading: data.source, sources: addSource(message.sources, data.source) };
  if (event === "notice") return typeof data.notice === "string" ? { ...message, notice: data.notice } : message;
  if (event === "citations") return { ...message, citations: data.citations };
  if (event === "done" && data.cut) return { ...message, cut: data.cut };
  return message;
}

// The messages after an event of the reply that is streaming into the last one.
// An event that changes nothing returns the same list.
export function applyToLast(messages, event) {
  const last = messages[messages.length - 1];
  const next = applyEvent(last, event);
  return next === last ? messages : [...messages.slice(0, -1), next];
}

// The messages once a reply ended before it was complete, partial being
// "stopped" or "error". Text that arrived stays, marked. With none, the reply
// goes and the conversation is the history it was asked with.
export function endReply(messages, history, partial) {
  const last = messages[messages.length - 1];
  return last.content ? [...messages.slice(0, -1), { ...last, partial }] : history;
}

export const retryHistory = (messages) => messages.filter((m) => !m.partial);
