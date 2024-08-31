import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import express from "express";
import { createHttpServer, listenLocal } from "../src/http-server.js";

const app = express();
app.get("/", (_req, res) => res.send("ok"));

async function serve(options) {
  const server = createHttpServer(app, options);
  await new Promise((r) => server.listen(0, r));
  return server;
}

function raw(port, text) {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1", () => socket.write(text));
    let data = "";
    socket.on("data", (c) => (data += c));
    socket.on("close", () => resolve(data));
    socket.on("error", () => resolve(data));
  });
}

test("serves a normal request", async () => {
  const server = await serve();
  try {
    assert.equal(await (await fetch(`http://localhost:${server.address().port}/`)).text(), "ok");
  } finally {
    server.close();
  }
});

test("refuses request headers larger than the limit", async () => {
  const server = await serve({ maxHeaderSize: 2048 });
  try {
    const reply = await raw(server.address().port, `GET / HTTP/1.1\r\nHost: x\r\nX-Big: ${"a".repeat(4000)}\r\n\r\n`);
    assert.match(reply, /^HTTP\/1\.1 431/);
  } finally {
    server.close();
  }
});

test("closes a request whose body never arrives", { timeout: 5000 }, async () => {
  const server = await serve({ requestTimeoutMs: 200 });
  try {
    const reply = await raw(server.address().port, "POST / HTTP/1.1\r\nHost: x\r\nContent-Length: 100\r\n\r\n{");
    assert.match(reply, /^HTTP\/1\.1 408/);
  } finally {
    server.close();
  }
});

test("listens on the loopback address only, so the network cannot reach the key", async () => {
  const server = await listenLocal(createHttpServer(app), 0);
  try {
    assert.equal(server.address().address, "127.0.0.1");
  } finally {
    server.close();
  }
});

test("reports a port that is already taken instead of failing later", async () => {
  const first = await listenLocal(createHttpServer(app), 0);
  try {
    await assert.rejects(listenLocal(createHttpServer(app), first.address().port), { code: "EADDRINUSE" });
  } finally {
    first.close();
  }
});

test("leaves no error listener behind once it listens, so a later server error is not swallowed", async () => {
  const server = createHttpServer(app);
  const before = server.listenerCount("error");
  await listenLocal(server, 0);
  try {
    assert.equal(server.listenerCount("error"), before);
  } finally {
    server.close();
  }
});
