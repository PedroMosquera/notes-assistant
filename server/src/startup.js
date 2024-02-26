// What the server says about its setup when it starts. The key itself is
// never printed, only whether it is there.
export function setupLines(env) {
  const lines = [];
  if (!env.OPENAI_API_KEY) lines.push("OPENAI_API_KEY is not set, so every chat will fail. Put it in .env.");
  lines.push(env.NOTES_DIR ? `using notes from ${env.NOTES_DIR}` : "NOTES_DIR is not set, so chats do not use any notes.");
  return lines;
}
