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
