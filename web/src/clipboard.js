// the Clipboard API needs a secure page, so fall back to execCommand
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

export const copyLabel = (state, key, label) => (state.key === key ? (state.ok ? "Copied" : "Copy failed") : label);
