import { formatNotes } from "./prompt.js";

const MAX_NOTE_CHARS = 6000;

export const READ_NOTE = {
  name: "read_note",
  description:
    "Read one whole note when the excerpts you were given are cut off or do not include what the user asked about. Use only a path from the notes you were given.",
  parameters: {
    type: "object",
    properties: {
      source: { type: "string", description: "The note path exactly as shown in the source attribute." },
    },
    required: ["source"],
  },
};

// Runs a model-requested tool call. The model's arguments are untrusted, so
// every failure becomes a short message for the model instead of an exception,
// plus a reason for the server log (never the arguments, which are untrusted).
export function runTool(name, rawArgs, readNote) {
  if (name !== READ_NOTE.name) return { text: "Unknown tool.", reason: "unknown tool" };
  let args;
  try {
    args = JSON.parse(rawArgs);
  } catch {
    return { text: "The arguments were not valid JSON.", reason: "arguments are not JSON" };
  }
  if (typeof args?.source !== "string") return { text: "A note path is required.", reason: "no path" };
  const text = readNote(args.source);
  if (text === undefined) {
    return {
      text: "There is no note with that path. Use a path from the notes you were given.",
      reason: "no such note",
    };
  }
  const shown =
    text.length > MAX_NOTE_CHARS
      ? `${text.slice(0, MAX_NOTE_CHARS)}\n[note cut at ${MAX_NOTE_CHARS} characters]`
      : text;
  return { text: formatNotes([{ source: args.source, text: shown }]), source: args.source };
}
