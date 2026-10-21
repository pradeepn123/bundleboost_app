// Small in-memory rate limiter for the public (unauthenticated) endpoints.
//
// /api/widget/* and /api/analytics/track are reachable by anyone on the
// internet and hit MongoDB on every call, so without a cap a single script can
// run up the database bill and crowd out real storefront traffic.
//
// Deliberately dependency-free and per-process: the app runs as a single
// instance today. If it's ever scaled horizontally this should move to a shared
// store (Redis) so the limit is enforced across instances rather than per-pod.

const buckets = new Map(); // key -> { count, resetAt }

// Drop expired buckets so the map can't grow without bound.
const SWEEP_INTERVAL_MS = 60_000;
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, b] of buckets) {
    if (b.resetAt <= now) buckets.delete(key);
  }
}, SWEEP_INTERVAL_MS);
sweeper.unref?.(); // never keep the process alive just for the sweep

function rateLimit({ windowMs = 60_000, max = 120, keyPrefix = '' } = {}) {
  return function rateLimitMiddleware(req, res, next) {
    // `trust proxy` is set in index.js, so req.ip is the real client IP on Render.
    const key = `${keyPrefix}:${req.ip || 'unknown'}`;
    const now = Date.now();

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    const remaining = Math.max(0, max - bucket.count);
    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', remaining);
    res.setHeader('RateLimit-Reset', Math.ceil((bucket.resetAt - now) / 1000));

    if (bucket.count > max) {
      res.setHeader('Retry-After', Math.ceil((bucket.resetAt - now) / 1000));
      return res.status(429).json({ success: false, error: 'Too many requests' });
    }
    next();
  };
}

module.exports = rateLimit;
