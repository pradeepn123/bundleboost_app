const crypto = require('crypto');
const log = require('../utils/logger');

// Tags every request with a short id so a merchant's "something broke" report
// can be matched to the exact log line. Returned on errors as `reference`.
function requestId(req, res, next) {
  req.id = crypto.randomBytes(6).toString('hex');
  res.setHeader('X-Request-Id', req.id);
  next();
}

// 404 for unmatched *API* routes. Without this they fall through to the React
// catch-all and a fetch for a mistyped endpoint resolves with index.html,
// which surfaces as a confusing "Unexpected token <" JSON parse error.
function apiNotFound(req, res, next) {
  if (req.path.startsWith('/api/') || req.path.startsWith('/webhooks/')) {
    return res.status(404).json({ success: false, error: 'Not found' });
  }
  next();
}

// Final Express error handler. Express 5's default replies with an HTML stack
// trace, which leaks file paths and internals to the client — this returns a
// plain JSON body and keeps the detail in the logs.
// eslint-disable-next-line no-unused-vars -- Express needs the 4-arg signature
function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;

  log.error('Request failed', {
    err,
    reqId: req.id,
    method: req.method,
    path: req.path,
    shop: req.shopDomain,
    status,
  });

  if (res.headersSent) return next(err);

  res.status(status).json({
    success: false,
    // 4xx messages are ours and safe to show; 5xx could be anything.
    error: status < 500 ? err.message : 'Something went wrong on our end.',
    reference: req.id,
  });
}

// Process-level guards. On modern Node an unhandled promise rejection
// terminates the process — a single missed .catch() in any route would take the
// whole app down for every merchant. Log it and keep serving instead.
function installProcessGuards() {
  process.on('unhandledRejection', (reason) => {
    log.error('Unhandled promise rejection', {
      err: reason instanceof Error ? reason : new Error(String(reason)),
    });
  });

  // An uncaught exception leaves the process in an undefined state, so here we
  // log and exit deliberately — the host restarts us clean. The difference from
  // crashing is that the reason gets recorded first.
  process.on('uncaughtException', (err) => {
    log.error('Uncaught exception — shutting down', { err });
    setTimeout(() => process.exit(1), 100).unref();
  });
}

module.exports = { requestId, apiNotFound, errorHandler, installProcessGuards };
