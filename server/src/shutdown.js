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
    // idle keep-alive sockets would hold server.close open
    server.closeIdleConnections();
    sweep = setInterval(() => server.closeIdleConnections(), 100);
    sweep.unref();
    timer = setTimeout(forceExit, graceMs);
    timer.unref();
  };
  for (const signal of ["SIGINT", "SIGTERM"]) proc.on(signal, () => onSignal(signal));
}
