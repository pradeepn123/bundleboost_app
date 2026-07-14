const axios = require('axios');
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

async function verifySession(req, res, next) {
  const shopDomain = req.session?.shopDomain || req.query.shop;

  if (!shopDomain) {
    return res.status(401).json({ error: "Unauthorized: no shop in session" });
  }

  try {
    const shop = await Shop.findOne({ shopDomain, isActive: true });
    if (!shop) {
      return res.status(401).json({ error: "Unauthorized: shop not installed" });
    }

    let accessToken = shop.accessToken;

    // Auto-refresh if token is expired (with 5-min buffer)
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
