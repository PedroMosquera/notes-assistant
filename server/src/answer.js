// Strict mode needs every property required and no others, so a citation
// without a section says null. The model writes the keys in schema order,
// which is what lets the answer stream before the citations arrive.
export const ANSWER_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "notes_answer",
    strict: true,
    schema: {
      type: "object",
      properties: {
        answer: { type: "string" },
        citations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              source: { type: "string" },
              section: { type: ["string", "null"] },
            },
            required: ["source", "section"],
            additionalProperties: false,
          },
        },
      },
      required: ["answer", "citations"],
      additionalProperties: false,
    },
  },
};

// The model's JSON as { answer, citations: [{ source, section }] }. A reply
// cut off at the token limit does not parse, so it has no citations.
export function parseAnswer(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { answer: "", citations: [] };
  }
  const answer = typeof parsed?.answer === "string" ? parsed.answer : "";
  const list = Array.isArray(parsed?.citations) ? parsed.citations : [];
  const citations = list
    .filter((c) => typeof c?.source === "string")
    .map((c) => ({ source: c.source, section: typeof c.section === "string" ? c.section : null }));
  return { answer, citations };
}

const ESCAPES = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
const SPACE = /\s/;

// Index of the quote that ends the string starting at start, or -1.
function stringEnd(json, start) {
  for (let i = start + 1; i < json.length; i += 1) {
    if (json[i] === "\\") i += 1;
    else if (json[i] === '"') return i;
  }
  return -1;
}

function skipSpace(json, i) {
  while (i < json.length && SPACE.test(json[i])) i += 1;
  return i;
}

// Decodes the string from start up to its closing quote or the end of what has
// arrived. An escape or a surrogate pair that is not all there yet is left for
// the next call, so the result only ever grows.
function decodedPrefix(json, start) {
  let out = "";
  for (let i = start; i < json.length && json[i] !== '"'; ) {
    if (json[i] !== "\\") {
      out += json[i];
      i += 1;
    } else if (json[i + 1] === "u") {
      const hex = json.slice(i + 2, i + 6);
      if (hex.length < 4) break;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 6;
    } else if (i + 1 < json.length) {
      out += ESCAPES[json[i + 1]] ?? json[i + 1];
      i += 2;
    } else {
      break;
    }
  }
  return /[\ud800-\udbff]$/.test(out) ? out.slice(0, -1) : out;
}

// The text of the top level "answer" field of a JSON object that is still
// arriving, so far as it has arrived.
export function partialAnswer(json) {
  let depth = 0;
  for (let i = 0; i < json.length; i += 1) {
    const ch = json[i];
    if (ch === "{" || ch === "[") depth += 1;
    else if (ch === "}" || ch === "]") depth -= 1;
    else if (ch === '"') {
      const end = stringEnd(json, i);
      if (end === -1) return "";
      const after = skipSpace(json, end + 1);
      if (depth === 1 && json[after] === ":" && json.slice(i + 1, end) === "answer") {
        const value = skipSpace(json, after + 1);
        return json[value] === '"' ? decodedPrefix(json, value + 1) : "";
      }
      i = end;
    }
  }
  return "";
}
