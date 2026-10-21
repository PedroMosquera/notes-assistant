import http from "node:http";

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

export function listenLocal(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    // loopback only, other machines must not reach the key
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}
