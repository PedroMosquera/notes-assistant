export const keyboardHint = (status) =>
  status === "loading" ? "Escape stops the reply." : "Enter sends. Shift+Enter starts a new line.";

// What an assistant message shows before its first token arrives.
export function placeholderText(message) {
  if (message.content) return null;
  return message.reading ? `Reading ${message.reading}` : "Waiting for the model";
}

export const partialNote = (reason) =>
  reason === "stopped" ? "Stopped." : reason ? "The reply was cut off." : null;
