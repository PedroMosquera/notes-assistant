import http from "node:http";

// Node's defaults allow 16 KiB of headers and five minutes to send a request.
// This server takes chat messages of at most 64 KiB, so both are tighter.
export function createHttpServer(app, { maxHeaderSize = 8192, requestTimeoutMs = 30_000 } = {}) {
  return http.createServer(
    {
      maxHeaderSize,
      requestTimeout: requestTimeoutMs,
      connectionsCheckingInterval: Math.min(requestTimeoutMs, 5000),
    },
    app
  );
}
