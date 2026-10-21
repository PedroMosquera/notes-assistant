export function createLimiter({ limit, windowMs, now = () => performance.now() }) {
  const times = [];
  return () => {
    const t = now();
    while (times.length > 0 && times[0] <= t - windowMs) times.shift();
    if (times.length >= limit) return { ok: false, retryAfterMs: times[0] + windowMs - t };
    times.push(t);
    return { ok: true };
  };
}
