// Resolves to whether the text was copied. The Clipboard API needs a secure
// page and a permission grant, so the old selection-and-copy route is kept for
// when it refuses.
export async function copyText(text, env = globalThis) {
  try {
    await env.navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyThroughSelection(text, env.document);
  }
}

function copyThroughSelection(text, document) {
  if (!document) return false;
  const field = document.createElement("textarea");
  field.value = text;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  try {
    field.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
  }
}

// state is { key, ok } for the last copy, with key naming the button used.
export const copyLabel = (state, key, label) => (state.key === key ? (state.ok ? "Copied" : "Copy failed") : label);
