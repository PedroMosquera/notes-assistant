export const keyboardHint = (status) =>
  status === "loading" ? "Escape stops the reply." : "Enter sends. Shift+Enter starts a new line.";

// What an assistant message shows before its first token arrives.
export function placeholderText(message) {
  if (message.content) return null;
  return message.reading ? `Reading ${message.reading}` : "Waiting for the model";
}

// What a reply that did not end where the model meant it to says about it.
export function replyNote(message) {
  if (message.partial === "stopped") return "Stopped.";
  if (message.partial) return "The reply was cut off.";
  if (message.cut === "length") return "The reply reached its length limit. Ask for the rest to continue.";
  return null;
}

// What a key in the message field does: "send", "stop" or null to leave it to
// the field. During an input method composition, Enter confirms it and Escape
// cancels it, so neither is ours.
export function keyAction(event, status) {
  if (event.isComposing) return null;
  if (event.key === "Escape") return status === "loading" ? "stop" : null;
  if (event.key === "Enter" && !event.shiftKey) return "send";
  return null;
}

// Text for the hidden status region. The thread is busy while a reply streams,
// so screen readers hold it back, and a button whose label changes to Copied
// is not read out either.
export function liveStatus({ status, last, copied }) {
  if (status === "loading") return placeholderText(last) ?? "";
  if (copied.key !== null) return copied.ok ? "Copied" : "Copy failed";
  return "";
}

// Shown when storing the conversation failed, for example in a private window
// or with site data blocked, and the page would otherwise look as if it were
// kept.
export const saveNotice = ({ failed, hasMessages }) =>
  failed && hasMessages ? "The latest changes could not be saved in this browser, so closing the page loses them." : null;

// label is the button's visible text and i the index of the reply in messages.
export function replyButtonName(label, messages, i) {
  const n = messages.slice(0, i + 1).filter((m) => m.role === "assistant").length;
  return label === "Copy citations" ? `${label} of reply ${n}` : `${label} reply ${n}`;
}
