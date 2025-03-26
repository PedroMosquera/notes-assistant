import { access } from "node:fs/promises";
import path from "node:path";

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

// Settings that cannot work at all, one sentence each, so a typo in .env is
// one readable line at startup and not a stack trace from listen. An empty
// value counts as not set.
export function configProblems(env) {
  const problems = [];
  const port = env.PORT?.trim();
  if (port && !(/^\d+$/.test(port) && Number(port) >= 1 && Number(port) <= 65535)) {
    problems.push(`PORT must be a whole number from 1 to 65535, not "${port.slice(0, 20)}".`);
  }
  if (env.NOTES_DIR && !env.NOTES_DIR.trim()) problems.push("NOTES_DIR is set but empty. Give it a folder or remove it.");
  return problems;
}

// A sentence when the built web app is missing from webDir, or null.
export async function webAppProblem(webDir) {
  try {
    await access(path.join(webDir, "index.html"));
    return null;
  } catch {
    return "The web app is not built. Run npm run build, or start with npm start, which builds it.";
  }
}
