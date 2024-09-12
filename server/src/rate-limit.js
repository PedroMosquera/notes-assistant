// A sliding window over the whole server, not per address: it only listens on
// 127.0.0.1, so every request comes from this machine. It is there so a page
// or script stuck in a loop cannot keep spending the key. Returns a function
// that answers { ok: true } or { ok: false, retryAfterMs } for each request.
export function createLimiter({ limit, windowMs, now = Date.now }) {
  const times = [];
  return () => {
    const t = now();
    while (times.length > 0 && times[0] <= t - windowMs) times.shift();
    if (times.length >= limit) return { ok: false, retryAfterMs: times[0] + windowMs - t };
    times.push(t);
    return { ok: true };
  };
}
