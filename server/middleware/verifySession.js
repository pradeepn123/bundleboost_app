const axios = require('axios');
const jwt   = require('jsonwebtoken');
const Shop  = require("../models/Shop");

async function refreshAccessToken(shop) {
  if (!shop.refreshToken) return null;
  try {
    const res = await axios.post(
      `https://${shop.shopDomain}/admin/oauth/access_token`,
      {
        client_id:     process.env.SHOPIFY_API_KEY,
        client_secret: process.env.SHOPIFY_API_SECRET,
        grant_type:    'refresh_token',
        refresh_token: shop.refreshToken,
      }
    );
    const { access_token, refresh_token, expires_in } = res.data;
    const tokenExpiresAt = expires_in ? new Date(Date.now() + expires_in * 1000) : null;
    const update = { accessToken: access_token };
    if (refresh_token)  update.refreshToken   = refresh_token;
    if (tokenExpiresAt) update.tokenExpiresAt = tokenExpiresAt;
    await Shop.updateOne({ shopDomain: shop.shopDomain }, update);
    console.log('[verifySession] Token refreshed for', shop.shopDomain);
    return access_token;
  } catch (err) {
    console.error('[verifySession] Token refresh failed:', err.message);
    return null;
  }
}

// Verifies a Shopify session token (JWT) issued by App Bridge's window.shopify.idToken().
// Throws if the signature, audience, or expiry don't check out. Returns the shop domain
// from the token's `dest` claim — this is the only trustworthy source of "which shop is
// this request for," since it's cryptographically signed by Shopify, unlike a client-
// supplied `?shop=` query param which anyone can set to any value.
function verifyShopifySessionToken(token) {
  const payload = jwt.verify(token, process.env.SHOPIFY_API_SECRET, {
    algorithms: ['HS256'],
    audience: process.env.SHOPIFY_API_KEY,
    clockTolerance: 5,
  });
  const dest = new URL(payload.dest);
  return dest.hostname;
}

async function verifySession(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "Unauthorized: missing session token" });
  }

  let shopDomain;
  try {
    shopDomain = verifyShopifySessionToken(token);
  } catch (err) {
    return res.status(401).json({ error: "Unauthorized: invalid session token" });
  }

  try {
    const shop = await Shop.findOne({ shopDomain, isActive: true });
    if (!shop) {
      return res.status(401).json({ error: "Unauthorized: shop not installed" });
    }

    let accessToken = shop.accessToken;

    // Auto-refresh if token is expired (with 5-min buffer) — only relevant for the rare
    // shop still holding a legacy online token; offline tokens (the default since the
    // grant_options[]=per-user fix) don't expire and have no refresh token.
    if (shop.tokenExpiresAt && shop.refreshToken) {
      const fiveMinFromNow = new Date(Date.now() + 5 * 60 * 1000);
      if (shop.tokenExpiresAt < fiveMinFromNow) {
        const newToken = await refreshAccessToken(shop);
        if (newToken) accessToken = newToken;
      }
    }

    req.shopDomain  = shopDomain;
    req.accessToken = accessToken;
    next();
  } catch (err) {
    console.error("verifySession error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
}

module.exports = verifySession;
