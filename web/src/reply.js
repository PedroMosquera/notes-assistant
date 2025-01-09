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
