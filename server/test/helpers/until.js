export async function until(condition, { timeoutMs = 3000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("until: the condition did not become true in time");
    await new Promise((r) => setTimeout(r, 5));
  }
}
