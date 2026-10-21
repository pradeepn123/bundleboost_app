const crypto = require('crypto');

// Verifies a Shopify webhook's HMAC signature against the raw request body.
//
// Returns false (never throws) for a missing, malformed or mismatched
// signature: timingSafeEqual throws on a length mismatch and Buffer.from throws
// on undefined, so an unsigned request used to crash the handler into a 500 —
// and Shopify treats repeated 5xx as a failing endpoint, eventually disabling
// delivery for that topic.
//
// Lives here rather than inline in the route so it can be unit tested.
function verifyWebhookHmac(req, secret = process.env.SHOPIFY_API_SECRET) {
  const hmac = req.headers?.['x-shopify-hmac-sha256'];
  if (typeof hmac !== 'string' || !hmac) return false;
  if (!Buffer.isBuffer(req.body)) return false;
  if (!secret) return false;

  const digest = crypto.createHmac('sha256', secret).update(req.body).digest('base64');
  const a = Buffer.from(digest, 'utf8');
  const b = Buffer.from(hmac, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { verifyWebhookHmac };
