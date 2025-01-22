// Waits until condition() is true, so a test follows the event it needs and
// not a guessed number of milliseconds. Fails after timeoutMs.
export async function until(condition, { timeoutMs = 3000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("until: the condition did not become true in time");
    await new Promise((r) => setTimeout(r, 5));
  }
}
