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

export const sse = (res, deltas) => {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const d of deltas) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: d } }] })}\n\n`);
};
