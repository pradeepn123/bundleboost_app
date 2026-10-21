const express = require("express");
const crypto  = require("crypto");
const axios   = require("axios");
const Shop    = require("../models/Shop");
const Nonce   = require("../models/Nonce");
const { isValidShopDomain } = require("../utils/shopDomain");

const router = express.Router();

// Step 1 — redirect merchant to Shopify OAuth consent screen
router.get("/", async (req, res) => {
  const shop = req.query.shop;
  if (!isValidShopDomain(shop)) return res.status(400).send("Invalid shop parameter");

  const nonce = crypto.randomBytes(16).toString("hex");

  // Persist nonce in MongoDB so it survives server restarts (nodemon, deploys).
  // Must use $set so the `shop` field is not dropped on update.
  await Nonce.findOneAndUpdate(
    { shop },
    { $set: { nonce, createdAt: new Date() } },
    { upsert: true }
  );

  // No grant_options[]=per-user here — that requests a short-lived "online" token
  // tied to the installing staff member's session (expires in hours). This app runs
  // background work (price rule sync, order webhooks) outside any user session, so
  // it needs the permanent "offline" token Shopify issues by default.
  const redirectUri = `${process.env.APP_URL}/auth/callback`;
  const installUrl =
    `https://${shop}/admin/oauth/authorize` +
    `?client_id=${process.env.SHOPIFY_API_KEY}` +
    `&scope=${process.env.SHOPIFY_SCOPES}` +
    `&state=${nonce}` +
    `&redirect_uri=${redirectUri}`;

  console.log('[Auth] OAuth started for', shop, '| scopes:', process.env.SHOPIFY_SCOPES);

  // Break out of Shopify's embedded iframe before redirecting to OAuth.
  const safeUrl = JSON.stringify(installUrl);
  res.send(`<!DOCTYPE html>
<html>
<head><title>BundleBoost</title></head>
<body style="font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;background:#f6f6f7">
  <p style="font-size:15px;color:#202223">Redirecting to Shopify...</p>
  <p style="font-size:13px;color:#6d7175">If nothing happens, <a href="${installUrl}" target="_top" style="color:#008060">click here</a>.</p>
  <script>
    try { window.top.location.href = ${safeUrl}; }
    catch(e) { try { window.parent.location.href = ${safeUrl}; } catch(e2) { window.location.href = ${safeUrl}; } }
  </script>
</body>
</html>`);
});

// Step 2 — Shopify redirects back here with a code
router.get("/callback", async (req, res) => {
  const { shop, code, state, hmac } = req.query;

  if (!isValidShopDomain(shop) || !code || !state) {
    return res.status(400).send("Invalid or missing required parameters");
  }

  // Validate nonce from DB
  const nonceRecord = await Nonce.findOne({ shop });
  console.log('[Auth] Callback nonce check | shop:', shop, '| got state:', state, '| DB nonce:', nonceRecord?.nonce);
  if (!nonceRecord || state !== nonceRecord.nonce) {
    const retryUrl = `${process.env.APP_URL}/auth?shop=${shop}`;
    return res.status(403).send(`<!DOCTYPE html>
<html><head><title>BundleBoost - Auth Error</title></head>
<body style="font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;background:#f6f6f7;text-align:center">
  <p style="font-size:16px;font-weight:700;color:#d82c0d">Authorization error</p>
  <p style="color:#6d7175;font-size:13px">Session mismatch — please try again.</p>
  <a href="${retryUrl}" style="margin-top:16px;background:#008060;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-size:14px;font-weight:600">Retry installation →</a>
</body></html>`);
  }
  await Nonce.deleteOne({ shop });

  // Validate HMAC
  const params = { ...req.query };
  delete params.hmac;
  delete params.signature;
  const message = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  const digest = crypto
    .createHmac("sha256", process.env.SHOPIFY_API_SECRET)
    .update(message)
    .digest("hex");

  const digestBuf = Buffer.from(digest, 'utf8');
  const hmacBuf   = Buffer.from(String(hmac || ''), 'utf8');
  if (digestBuf.length !== hmacBuf.length || !crypto.timingSafeEqual(digestBuf, hmacBuf)) {
    console.error('[Auth] HMAC validation failed for', shop);
    return res.status(403).send("HMAC validation failed");
  }

  try {
    // Exchange code for permanent access token
    const tokenResponse = await axios.post(
      `https://${shop}/admin/oauth/access_token`,
      {
        client_id:     process.env.SHOPIFY_API_KEY,
        client_secret: process.env.SHOPIFY_API_SECRET,
        code,
      }
    );

    const { access_token, scope, refresh_token, expires_in } = tokenResponse.data;
    const tokenExpiresAt = expires_in ? new Date(Date.now() + expires_in * 1000) : null;
    console.log('[Auth] Token saved for', shop, '| scope:', scope, '| expires_in:', expires_in);

    // Fetch shop currency
    let currency = 'USD';
    try {
      const shopRes = await axios.get(
        `https://${shop}/admin/api/2025-01/shop.json`,
        { headers: { 'X-Shopify-Access-Token': access_token } }
      );
      currency = shopRes.data.shop?.currency || 'USD';
    } catch (e) {
      console.warn('[Auth] Could not fetch shop currency, defaulting to USD');
    }

    const update = { accessToken: access_token, scope, isActive: true, currency };
    if (refresh_token)   update.refreshToken   = refresh_token;
    if (tokenExpiresAt)  update.tokenExpiresAt = tokenExpiresAt;

    await Shop.findOneAndUpdate(
      { shopDomain: shop },
      update,
      { upsert: true, returnDocument: "after" }
    );

    req.session.shopDomain = shop;

    res.redirect(`${process.env.APP_URL}?shop=${shop}`);
  } catch (err) {
    console.error('[Auth] OAuth callback error:', err.message);
    res.status(500).send("OAuth failed: " + err.message);
  }
});

module.exports = router;
