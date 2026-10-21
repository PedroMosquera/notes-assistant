import http from "node:http";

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

const chunk = (delta, finish_reason = null) =>
  `data: ${JSON.stringify({
    id: "chatcmpl-test",
    object: "chat.completion.chunk",
    created: 1687000000,
    model: "gpt-4o-mini-2024-07-18",
    choices: [{ index: 0, delta, finish_reason }],
  })}\n\n`;

const startStream = (res) => res.writeHead(200, { "Content-Type": "text/event-stream" });

const usageChunk = ([input, output]) =>
  `data: ${JSON.stringify({
    id: "chatcmpl-test",
    object: "chat.completion.chunk",
    created: 1687000000,
    model: "gpt-4o-mini-2024-07-18",
    choices: [],
    usage: { prompt_tokens: input, completion_tokens: output, total_tokens: input + output },
  })}\n\n`;

export const sse = (res, deltas, { stall = false, finish = "stop", usage } = {}) => {
  startStream(res);
  res.write(chunk({ role: "assistant", content: "" }));
  for (const d of deltas) res.write(chunk({ content: d }));
  if (!stall) res.write(chunk({}, finish));
  if (usage) res.write(usageChunk(usage));
};

export const sseAnswer = (res, deltas, { citations = [], ...options } = {}) =>
  sse(res, ['{"answer":"', ...deltas.map((d) => JSON.stringify(d).slice(1, -1)), `","citations":${JSON.stringify(citations)}}`], options);

export const sseRefusal = (res, pieces) => {
  startStream(res);
  res.write(chunk({ role: "assistant", content: null, refusal: "" }));
  for (const p of pieces) res.write(chunk({ refusal: p }));
  res.write(chunk({}, "stop"));
  res.end("data: [DONE]\n\n");
};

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

export function embeddingsBody(body, vector) {
  const data = [body.input].flat().map((_, index) => {
    const values = vector(index);
    const embedding = body.encoding_format === "base64" ? Buffer.from(new Float32Array(values).buffer).toString("base64") : values;
    return { object: "embedding", index, embedding };
  });
  return JSON.stringify({ object: "list", data, model: body.model, usage: { prompt_tokens: 1, total_tokens: 1 } });
}
