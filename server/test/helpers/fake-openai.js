import http from "node:http";

// Stands in for the OpenAI chat completions endpoint. The behaviour function
// gets the parsed request body and the response, and writes a reply with sse
// or sseToolCalls, so a test decides what the model says and can record
// what was sent.
export async function withFakeOpenAI(behaviour, fn) {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => behaviour(JSON.parse(body), res));
  });
  await new Promise((r) => server.listen(0, r));
  const configuration = { baseURL: `http://localhost:${server.address().port}/v1` };
  try {
    await fn(configuration);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
}

// Chunks carry the fields the real API sends on every event, because langchain
// reads index and finish_reason while assembling the reply.
const chunk = (delta, finish_reason = null) =>
  `data: ${JSON.stringify({
    id: "chatcmpl-test",
    object: "chat.completion.chunk",
    created: 1687000000,
    model: "gpt-4o-mini-2024-07-18",
    choices: [{ index: 0, delta, finish_reason }],
  })}\n\n`;

const startStream = (res) => res.writeHead(200, { "Content-Type": "text/event-stream" });

// With stream_options.include_usage the API ends with a chunk that has no
// choices and the token counts of the whole request.
const usageChunk = ([input, output]) =>
  `data: ${JSON.stringify({
    id: "chatcmpl-test",
    object: "chat.completion.chunk",
    created: 1687000000,
    model: "gpt-4o-mini-2024-07-18",
    choices: [],
    usage: { prompt_tokens: input, completion_tokens: output, total_tokens: input + output },
  })}\n\n`;

// Streams the tokens, then finishes with "stop" or the given finish reason.
// The caller ends the response. With stall the finish chunk is left out, like
// a provider that hangs mid-reply. usage is [input, output] tokens.
export const sse = (res, deltas, { stall = false, finish = "stop", usage } = {}) => {
  startStream(res);
  res.write(chunk({ role: "assistant", content: "" }));
  for (const d of deltas) res.write(chunk({ content: d }));
  if (!stall) res.write(chunk({}, finish));
  if (usage) res.write(usageChunk(usage));
};

// Streams a reply in the strict JSON answer format, the answer text in the
// given pieces, so the tokens a test sees are exactly those pieces.
export const sseAnswer = (res, deltas, { citations = [], ...options } = {}) =>
  sse(res, ['{"answer":"', ...deltas.map((d) => JSON.stringify(d).slice(1, -1)), `","citations":${JSON.stringify(citations)}}`], options);

// A strict JSON reply the model declines to give: the text comes in the
// delta's refusal field and content stays null.
export const sseRefusal = (res, pieces) => {
  startStream(res);
  res.write(chunk({ role: "assistant", content: null, refusal: "" }));
  for (const p of pieces) res.write(chunk({ refusal: p }));
  res.write(chunk({}, "stop"));
  res.end("data: [DONE]\n\n");
};

// Streams tool calls the way the API does: for each call its id and name
// first, then the arguments in pieces, and a finish reason of tool_calls.
// calls is [{ name, pieces, id? }]. text is what the model writes before the
// calls, which some models do.
export const sseToolCalls = (res, calls, { text = [], usage } = {}) => {
  startStream(res);
  res.write(chunk({ role: "assistant", content: text.length ? "" : null }));
  for (const t of text) res.write(chunk({ content: t }));
  calls.forEach(({ name, pieces, id = `call_${index + 1}` }, index) => {
    res.write(chunk({ tool_calls: [{ index, id, type: "function", function: { name, arguments: "" } }] }));
    for (const piece of pieces) res.write(chunk({ tool_calls: [{ index, function: { arguments: piece } }] }));
  });
  res.write(chunk({}, "tool_calls"));
  if (usage) res.write(usageChunk(usage));
  res.end("data: [DONE]\n\n");
};

export const sseToolCall = (res, name, pieces) => sseToolCalls(res, [{ name, pieces, id: "call_1" }]);

// The body of an embeddings answer. The openai SDK asks for base64 unless told
// otherwise and decodes it as little endian float32, so the fake answers in
// the format that was asked for.
export function embeddingsBody(body, vector) {
  const data = [body.input].flat().map((_, index) => {
    const values = vector(index);
    const embedding = body.encoding_format === "base64" ? Buffer.from(new Float32Array(values).buffer).toString("base64") : values;
    return { object: "embedding", index, embedding };
  });
  return JSON.stringify({ object: "list", data, model: body.model, usage: { prompt_tokens: 1, total_tokens: 1 } });
}
