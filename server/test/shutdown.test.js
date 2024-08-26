import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import http from "node:http";
import { shutdownOnSignal } from "../src/shutdown.js";

// server.arrived resolves once a request reaches the handler, so a test sends
// its signal while that request is really in flight and not still connecting.
async function listen(handler) {
  let arrived;
  const server = http.createServer((req, res) => {
    arrived();
    handler(req, res);
  });
  server.arrived = new Promise((r) => (arrived = r));
  await new Promise((r) => server.listen(0, r));
  return server;
}

const exits = () => {
  const codes = [];
  let resolve;
  const done = new Promise((r) => (resolve = r));
  return { codes, done, exit: (code) => (codes.push(code), resolve()) };
};

test("exits cleanly once the request in flight has finished", { timeout: 5000 }, async () => {
  let finish;
  const server = await listen((_req, res) => {
    res.writeHead(200);
    res.write("start");
    finish = () => res.end("end");
  });
  const proc = new EventEmitter();
  const { codes, done, exit } = exits();
  shutdownOnSignal(server, { proc, exit, graceMs: 3000, log: () => {} });
  const request = fetch(`http://localhost:${server.address().port}/`).then((r) => r.text());
  await server.arrived;
  proc.emit("SIGTERM");
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(codes, [], "waits for the reply in flight");
  finish();
  assert.equal(await request, "startend");
  await done;
  assert.deepEqual(codes, [0]);
});

test("stops accepting new connections as soon as the signal arrives", { timeout: 5000 }, async () => {
  const server = await listen((_req, res) => res.end("ok"));
  const port = server.address().port;
  const proc = new EventEmitter();
  const { done, exit } = exits();
  shutdownOnSignal(server, { proc, exit, graceMs: 3000, log: () => {} });
  proc.emit("SIGINT");
  await done;
  await assert.rejects(fetch(`http://localhost:${port}/`));
});

test("gives up on a request that never ends after the grace period and exits with 1", { timeout: 5000 }, async () => {
  const server = await listen((_req, res) => {
    res.writeHead(200);
    res.write("start");
  });
  const proc = new EventEmitter();
  const { codes, done, exit } = exits();
  shutdownOnSignal(server, { proc, exit, graceMs: 200, log: () => {} });
  fetch(`http://localhost:${server.address().port}/`).then((r) => r.text()).catch(() => {});
  await server.arrived;
  proc.emit("SIGTERM");
  await done;
  assert.deepEqual(codes, [1]);
});

test("a second signal exits at once", async () => {
  const server = await listen((_req, res) => {
    res.writeHead(200);
    res.write("start");
  });
  const proc = new EventEmitter();
  const { codes, exit } = exits();
  shutdownOnSignal(server, { proc, exit, graceMs: 60_000, log: () => {} });
  fetch(`http://localhost:${server.address().port}/`).then((r) => r.text()).catch(() => {});
  await server.arrived;
  proc.emit("SIGINT");
  proc.emit("SIGINT");
  assert.deepEqual(codes, [1]);
  server.closeAllConnections();
});

test("closes the open connections before exiting, since nothing runs after exit", { timeout: 5000 }, async () => {
  const server = await listen((_req, res) => {
    res.writeHead(200);
    res.write("start");
  });
  const order = [];
  const close = server.closeAllConnections.bind(server);
  server.closeAllConnections = () => (order.push("close"), close());
  const proc = new EventEmitter();
  shutdownOnSignal(server, { proc, exit: () => order.push("exit"), graceMs: 60_000, log: () => {} });
  fetch(`http://localhost:${server.address().port}/`).then((r) => r.text()).catch(() => {});
  await server.arrived;
  proc.emit("SIGINT");
  proc.emit("SIGINT");
  assert.deepEqual(order, ["close", "exit"]);
});

test("waits for beforeExit before exiting, and still exits after the grace time if it hangs", { timeout: 5000 }, async () => {
  const saved = [];
  const server = await listen((_req, res) => res.end("ok"));
  const proc = new EventEmitter();
  const first = exits();
  shutdownOnSignal(server, { proc, exit: first.exit, graceMs: 3000, log: () => {}, beforeExit: async () => {
    await new Promise((r) => setTimeout(r, 100));
    saved.push("saved");
  } });
  proc.emit("SIGTERM");
  await first.done;
  assert.deepEqual([saved, first.codes], [["saved"], [0]]);

  const other = await listen((_req, res) => res.end("ok"));
  const proc2 = new EventEmitter();
  const second = exits();
  // The interval stands for a write that never ends and keeps the process up.
  let busy;
  shutdownOnSignal(other, { proc: proc2, exit: second.exit, graceMs: 200, log: () => {}, beforeExit: () => new Promise(() => (busy = setInterval(() => {}, 50))) });
  proc2.emit("SIGTERM");
  await second.done;
  clearInterval(busy);
  assert.deepEqual(second.codes, [1]);
});
