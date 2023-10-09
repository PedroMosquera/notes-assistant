import http from "node:http";

// Stands in for the OpenAI chat completions endpoint. It replies in server-sent
// events with tokens derived from the last message, so a test can tell whose
// tokens reached which caller.
export async function withFakeOpenAI(behaviour, fn) {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => behaviour(JSON.parse(body), res));
  });
  await new Promise((r) => server.listen(0, r));
  const configuration = { basePath: `http://localhost:${server.address().port}/v1` };
  try {
    await fn(configuration);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
}

// Chunks carry the fields the real API sends on every event, because newer
// langchain versions read index and finish_reason while assembling the reply.
export const sse = (res, deltas, { stall = false } = {}) => {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  const chunk = (delta, finish_reason = null) =>
    `data: ${JSON.stringify({
      id: "chatcmpl-test",
      object: "chat.completion.chunk",
      created: 1687000000,
      model: "gpt-3.5-turbo-0613",
      choices: [{ index: 0, delta, finish_reason }],
    })}\n\n`;
  res.write(chunk({ role: "assistant", content: "" }));
  for (const d of deltas) res.write(chunk({ content: d }));
  if (!stall) res.write(chunk({}, "stop"));
};

// Streams a function call the way the API does: the name first, then the
// arguments in pieces, then a finish reason of function_call.
export const sseFunctionCall = (res, name, argumentPieces) => {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  const chunk = (delta, finish_reason = null) =>
    `data: ${JSON.stringify({
      id: "chatcmpl-test",
      object: "chat.completion.chunk",
      created: 1687000000,
      model: "gpt-3.5-turbo-0613",
      choices: [{ index: 0, delta, finish_reason }],
    })}\n\n`;
  res.write(chunk({ role: "assistant", content: null, function_call: { name, arguments: "" } }));
  for (const piece of argumentPieces) res.write(chunk({ function_call: { arguments: piece } }));
  res.write(chunk({}, "function_call"));
  res.end("data: [DONE]\n\n");
};
