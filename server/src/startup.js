// What the server says about its setup when it starts. The key itself is
// never printed, only whether it is there.
export function setupLines(env) {
  const lines = [];
  if (!env.OPENAI_API_KEY) lines.push("OPENAI_API_KEY is not set, so every chat will fail. Put it in .env.");
  lines.push(env.NOTES_DIR ? `using notes from ${env.NOTES_DIR}` : "NOTES_DIR is not set, so chats do not use any notes.");
  return lines;
}

// A sentence for a port the server cannot listen on, or null for an error
// that has no simple fix and should crash with its stack.
export function listenFailure(err, port) {
  if (err?.code === "EADDRINUSE") return `Port ${port} is already in use. Stop the other server or set PORT in .env.`;
  if (err?.code === "EACCES") return `Port ${port} needs more rights than this user has. Set PORT in .env to a number above 1023.`;
  return null;
}
