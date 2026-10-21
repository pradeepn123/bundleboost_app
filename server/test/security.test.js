// Tests for the security-critical pure functions: anything here getting a
// wrong answer means either a hole (forged webhook accepted, redirect to an
// attacker's host) or a false rejection that breaks real merchant traffic.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');

const { isValidShopDomain } = require('../utils/shopDomain');
const { verifyWebhookHmac } = require('../utils/verifyWebhook');
const rateLimit = require('../middleware/rateLimit');

// ── Shop domain validation ──────────────────────────────────────────────────
test('isValidShopDomain accepts real shop domains', () => {
  assert.equal(isValidShopDomain('whispo-demo.myshopify.com'), true);
  assert.equal(isValidShopDomain('a.myshopify.com'), true);
  assert.equal(isValidShopDomain('store-123.myshopify.com'), true);
  assert.equal(isValidShopDomain('UPPER.myshopify.com'), true);
});

test('isValidShopDomain rejects hosts that would redirect merchants off-Shopify', () => {
  // The suffix trick is the dangerous one: it reads as a Shopify domain but
  // resolves to the attacker's host, so OAuth would redirect there.
  assert.equal(isValidShopDomain('a.myshopify.com.evil.com'), false);
  assert.equal(isValidShopDomain('evil.com'), false);
  assert.equal(isValidShopDomain('evil.com/x.myshopify.com'), false);
  assert.equal(isValidShopDomain('shop.myshopify.com/../admin'), false);
  assert.equal(isValidShopDomain('-leading-dash.myshopify.com'), false);
  assert.equal(isValidShopDomain('.myshopify.com'), false);
  assert.equal(isValidShopDomain('shop.myshopify.com:8080'), false);
});

test('isValidShopDomain rejects non-strings and absurd lengths', () => {
  assert.equal(isValidShopDomain(undefined), false);
  assert.equal(isValidShopDomain(null), false);
  assert.equal(isValidShopDomain(''), false);
  assert.equal(isValidShopDomain(123), false);
  assert.equal(isValidShopDomain({}), false);
  assert.equal(isValidShopDomain('x'.repeat(300) + '.myshopify.com'), false);
});

// ── Webhook HMAC verification ───────────────────────────────────────────────
const SECRET = 'test-shared-secret';
const signedReq = (bodyObj, secret = SECRET) => {
  const body = Buffer.from(JSON.stringify(bodyObj));
  const hmac = crypto.createHmac('sha256', secret).update(body).digest('base64');
  return { headers: { 'x-shopify-hmac-sha256': hmac }, body };
};

test('verifyWebhookHmac accepts a correctly signed payload', () => {
  assert.equal(verifyWebhookHmac(signedReq({ id: 1 }), SECRET), true);
});

test('verifyWebhookHmac rejects a payload signed with the wrong secret', () => {
  assert.equal(verifyWebhookHmac(signedReq({ id: 1 }, 'wrong-secret'), SECRET), false);
});

test('verifyWebhookHmac rejects a tampered body', () => {
  const req = signedReq({ id: 1, total: '10.00' });
  req.body = Buffer.from(JSON.stringify({ id: 1, total: '0.01' }));
  assert.equal(verifyWebhookHmac(req, SECRET), false);
});

test('verifyWebhookHmac returns false rather than throwing on malformed input', () => {
  // Each of these threw before the fix, turning an unsigned request into a 500.
  // Shopify disables endpoints that keep returning 5xx.
  const body = Buffer.from('{}');
  assert.equal(verifyWebhookHmac({ headers: {}, body }, SECRET), false);
  assert.equal(verifyWebhookHmac({ headers: { 'x-shopify-hmac-sha256': 'short' }, body }, SECRET), false);
  assert.equal(verifyWebhookHmac({ headers: { 'x-shopify-hmac-sha256': '' }, body }, SECRET), false);
  assert.equal(verifyWebhookHmac({ headers: { 'x-shopify-hmac-sha256': 'abc' }, body: '{}' }, SECRET), false);
  assert.equal(verifyWebhookHmac({}, SECRET), false);
});

test('verifyWebhookHmac rejects a same-length but wrong signature', () => {
  const req = signedReq({ id: 1 });
  const len = req.headers['x-shopify-hmac-sha256'].length;
  req.headers['x-shopify-hmac-sha256'] = 'A'.repeat(len);
  assert.equal(verifyWebhookHmac(req, SECRET), false);
});

test('verifyWebhookHmac rejects when no secret is configured', () => {
  assert.equal(verifyWebhookHmac(signedReq({ id: 1 }), undefined), false);
});

// ── Rate limiting ───────────────────────────────────────────────────────────
function runLimiter(mw, ip) {
  let nexted = false;
  const res = {
    statusCode: 200, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
  mw({ ip }, res, () => { nexted = true; });
  return { allowed: nexted, res };
}

test('rateLimit allows up to the cap then returns 429', () => {
  const mw = rateLimit({ windowMs: 1000, max: 3, keyPrefix: 'cap' });
  const results = Array.from({ length: 5 }, () => runLimiter(mw, '1.1.1.1'));
  assert.equal(results.filter(r => r.allowed).length, 3);
  assert.equal(results.filter(r => !r.allowed).length, 2);
  assert.equal(results[4].res.statusCode, 429);
  assert.ok(results[4].res.headers['Retry-After'] >= 0);
});

test('rateLimit counts each IP separately', () => {
  const mw = rateLimit({ windowMs: 1000, max: 1, keyPrefix: 'perip' });
  assert.equal(runLimiter(mw, '2.2.2.2').allowed, true);
  assert.equal(runLimiter(mw, '2.2.2.2').allowed, false);
  // A second shopper must not be blocked by the first one's traffic.
  assert.equal(runLimiter(mw, '3.3.3.3').allowed, true);
});

test('rateLimit lets traffic through again once the window rolls over', async () => {
  const mw = rateLimit({ windowMs: 60, max: 1, keyPrefix: 'reset' });
  assert.equal(runLimiter(mw, '4.4.4.4').allowed, true);
  assert.equal(runLimiter(mw, '4.4.4.4').allowed, false);
  await new Promise(r => setTimeout(r, 80));
  assert.equal(runLimiter(mw, '4.4.4.4').allowed, true);
});

test('rateLimit reports remaining quota to the caller', () => {
  const mw = rateLimit({ windowMs: 1000, max: 10, keyPrefix: 'hdr' });
  const { res } = runLimiter(mw, '5.5.5.5');
  assert.equal(res.headers['RateLimit-Limit'], 10);
  assert.equal(res.headers['RateLimit-Remaining'], 9);
});
