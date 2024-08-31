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

// The Host check in app.js only stops DNS rebinding. Another machine on the
// network can send any Host header, so the server must not be reachable from it.
export function listenLocal(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}
