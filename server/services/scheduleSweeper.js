const mongoose = require('mongoose');
const Bundle = require('../models/Bundle');
const log = require('../utils/logger');

// Drafts bundles whose scheduled end time has passed.
//
// The admin tells merchants "by setting the end time the bundle will
// automatically be drafted after the end time". The storefront already hides
// expired bundles (widget.js filters on startAt/endAt), but `isActive` stayed
// true forever — so the promise was only half kept: the admin went on showing
// the bundle as Active indefinitely.
//
// Deliberately a simple interval rather than a cron dependency: the work is one
// indexed updateMany, and if a sweep is missed the next one catches up because
// the query is based on absolute time, not on "what changed since last run".
async function sweepExpiredBundles() {
  // Skip while the connection is down rather than firing a query that is certain
  // to fail. Without this a brief Atlas blip produced a stack trace every tick,
  // which looks like a recurring fault when it's really one dropped connection.
  if (mongoose.connection.readyState !== 1) return 0;

  const now = new Date();
  const res = await Bundle.updateMany(
    { isActive: true, endAt: { $ne: null, $lte: now } },
    { $set: { isActive: false } }
  );
  const changed = res.modifiedCount ?? res.nModified ?? 0;
  if (changed > 0) {
    log.info('Drafted bundles past their end time', { count: changed });
  }
  return changed;
}

const DEFAULT_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

function startScheduleSweeper(intervalMs = DEFAULT_INTERVAL_MS) {
  const run = () => sweepExpiredBundles().catch((err) => {
    // Never let a sweep failure take the process down — it retries next tick.
    // Transient connection errors are expected on shared database tiers, so
    // they're logged as a one-line warning; anything else keeps its stack.
    const transient = /PoolClearedOnNetworkError|MongoNetworkError|ETIMEDOUT|ECONNRESET|server monitor/i
      .test(`${err?.name} ${err?.message}`);
    if (transient) log.warn('Schedule sweep skipped — database connection unavailable');
    else log.error('Schedule sweep failed', { err });
  });

  run(); // catch anything that expired while the server was down
  const timer = setInterval(run, intervalMs);
  timer.unref?.(); // don't hold the process open just for the sweep
  return timer;
}

module.exports = { sweepExpiredBundles, startScheduleSweeper };
