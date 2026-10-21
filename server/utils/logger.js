// Structured logging.
//
// Render (and most hosts) collect stdout, but plain console.log lines are hard
// to search once there's real traffic. Emitting one JSON object per line means
// logs can be filtered by level, shop, or request id without regex guesswork,
// and it's the shape log drains (Datadog, Logtail, Better Stack) expect.
//
// Dependency-free on purpose: this runs on every request, and a logging library
// is not worth a new install + supply-chain surface for what fits in 40 lines.

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const MIN_LEVEL = LEVELS[process.env.LOG_LEVEL] || LEVELS.info;

// In dev, a human-readable line is far easier to scan than JSON.
const PRETTY = process.env.NODE_ENV !== 'production';

function serializeError(err) {
  if (!(err instanceof Error)) return err;
  return {
    name: err.name,
    message: err.message,
    // Stacks are for us, never for the client response.
    stack: err.stack,
    ...(err.response?.status ? { httpStatus: err.response.status } : {}),
    ...(err.response?.data ? { httpBody: err.response.data } : {}),
  };
}

function emit(level, msg, meta = {}) {
  if (LEVELS[level] < MIN_LEVEL) return;

  const entry = {
    level,
    msg,
    time: new Date().toISOString(),
    ...meta,
    ...(meta.err ? { err: serializeError(meta.err) } : {}),
  };

  const stream = level === 'error' || level === 'warn' ? console.error : console.log;

  if (PRETTY) {
    const { level: _l, msg: _m, time: _t, err, ...rest } = entry;
    const extras = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
    stream(`[${level.toUpperCase()}] ${msg}${extras}`);
    if (err?.stack) stream(err.stack);
    return;
  }
  stream(JSON.stringify(entry));
}

module.exports = {
  debug: (msg, meta) => emit('debug', msg, meta),
  info:  (msg, meta) => emit('info',  msg, meta),
  warn:  (msg, meta) => emit('warn',  msg, meta),
  error: (msg, meta) => emit('error', msg, meta),
};
