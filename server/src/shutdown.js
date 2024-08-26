// On SIGINT or SIGTERM the server stops taking connections, lets a reply that
// is streaming finish for up to graceMs, and then gives up on it. beforeExit
// runs at the same time and must also end within graceMs for a clean exit. A
// second signal gives up at once.
export function shutdownOnSignal(server, { proc = process, exit = process.exit, graceMs = 10_000, log = console.log, beforeExit = () => {} } = {}) {
  let closing = false;
  let exited = false;
  let timer;
  let sweep;
  const finish = (code) => {
    if (exited) return;
    exited = true;
    clearTimeout(timer);
    clearInterval(sweep);
    exit(code);
  };
  const forceExit = () => {
    server.closeAllConnections();
    finish(1);
  };
  const onSignal = (signal) => {
    if (closing) return forceExit();
    closing = true;
    log(`${signal} received, closing`);
    const saved = Promise.resolve()
      .then(beforeExit)
      .catch((err) => console.error("could not save before exit:", err?.name));
    server.close(() => saved.then(() => finish(0)));
    // Node 18 keeps a finished keep-alive connection open, which would hold
    // server.close forever, so idle ones are swept until the last reply ends.
    server.closeIdleConnections();
    sweep = setInterval(() => server.closeIdleConnections(), 100);
    sweep.unref();
    timer = setTimeout(forceExit, graceMs);
    timer.unref();
  };
  for (const signal of ["SIGINT", "SIGTERM"]) proc.on(signal, () => onSignal(signal));
}
