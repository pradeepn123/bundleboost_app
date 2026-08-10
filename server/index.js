require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const cookieSession = require("cookie-session");
const path = require("path");

const authRoutes = require("./routes/auth");
const bundleRoutes = require("./routes/bundles");
const abTestRoutes = require("./routes/abtests");
const webhookRoutes = require("./routes/webhooks");
const widgetRoutes = require("./routes/widget");
const analyticsRoutes = require("./routes/analytics");
const billingRoutes = require("./routes/billing");
const shopRoutes = require("./routes/shop");
const Shop = require("./models/Shop");

const app = express();
app.set("trust proxy", 1); // required for Railway/Render — enables correct IP and HTTPS detection
const PORT = process.env.PORT || 3001;
const CLIENT_BUILD = path.join(__dirname, "../client/build");

// Webhooks need raw body — mount before json parser
app.use("/webhooks", express.raw({ type: "application/json" }), webhookRoutes);

app.use(express.json());

// Widget API + Analytics tracking — called from Shopify storefronts, allow any origin
app.use("/api/widget", cors({ origin: "*" }), widgetRoutes);
app.use("/api/analytics", cors({ origin: "*" }), analyticsRoutes);
app.use("/widget", cors({ origin: "*" }), express.static(path.join(__dirname, "../widget")));

// Session + CORS must come before all admin/billing routes
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
// secure must be true when sameSite=none (Chrome 80+ requirement).
// Use APP_URL to detect HTTPS — ngrok is HTTPS even in dev.
const useSecureCookie = process.env.NODE_ENV === 'production'
  || (process.env.APP_URL || '').startsWith('https://');

app.use(
  cookieSession({
    name: "session",
    secret: process.env.SESSION_SECRET,
    maxAge: 24 * 60 * 60 * 1000,
    secure: useSecureCookie,
    sameSite: "none",
  })
);

// ── Shopify frame-ancestors CSP (required for embedded app to load in admin) ──
app.use((req, res, next) => {
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors https://admin.shopify.com https://*.myshopify.com;"
  );
  res.removeHeader('X-Frame-Options');
  next();
});

app.use("/auth", authRoutes);
app.use('/auth/billing', billingRoutes);
app.use("/api/bundles", bundleRoutes);
app.use("/api/bundles", abTestRoutes);
app.use("/api/shop", shopRoutes);

app.get("/health", (_, res) => res.json({ status: "ok" }));

// Serve React build static files — never cache index.html so new builds show instantly
app.use(express.static(CLIENT_BUILD, { index: false }));
app.use('/static', express.static(path.join(CLIENT_BUILD, 'static'), { maxAge: '1y', immutable: true }));

// Shopify loads APP_URL inside its admin iframe.
// Check the DB — redirect to OAuth if not installed, else serve the React app.
app.get("/", async (req, res) => {
  const shop = req.query.shop;
  if (!shop) {
    const defaultShop = 'whispo-demo.myshopify.com';
    const directUrl   = `${process.env.APP_URL}/?shop=${defaultShop}`;
    const adminUrl    = `https://${defaultShop}/admin/apps`;
    return res.send(`<!DOCTYPE html>
<html><head><title>BundleBoost</title></head>
<body style="font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;background:#f6f6f7;text-align:center;gap:12px">
  <p style="font-size:17px;font-weight:700;color:#202223">Open BundleBoost from your Shopify admin</p>
  <p style="color:#6d7175;font-size:13px;max-width:400px">This app must be launched from inside the Shopify admin panel.</p>
  <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap;justify-content:center">
    <a href="${adminUrl}" style="background:#008060;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-size:14px;font-weight:600">Open Shopify Admin →</a>
    <a href="${directUrl}" style="background:#fff;color:#202223;border:1px solid #c9cccf;padding:10px 20px;border-radius:6px;text-decoration:none;font-size:14px;font-weight:600">Open directly (dev)</a>
  </div>
</body></html>`);
  }
  try {
    const shopRecord = await Shop.findOne({ shopDomain: shop, isActive: true });
    if (!shopRecord) {
      const authUrl = `${process.env.APP_URL}/auth?shop=${shop}`;
      const safeUrl = JSON.stringify(authUrl);
      return res.send(`<!DOCTYPE html>
<html>
<head><title>BundleBoost</title></head>
<body style="font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;background:#f6f6f7">
  <p style="font-size:15px;color:#202223">Setting up BundleBoost...</p>
  <p style="font-size:13px;color:#6d7175">If nothing happens, <a href="${authUrl}" target="_top" style="color:#008060">click here to authorize</a>.</p>
  <script>
    try { window.top.location.href = ${safeUrl}; }
    catch(e) { try { window.parent.location.href = ${safeUrl}; } catch(e2) { window.location.href = ${safeUrl}; } }
  </script>
</body>
</html>`);
    }
    req.session.shopDomain = shop;
    res.set('Cache-Control', 'no-store').sendFile(path.join(CLIENT_BUILD, "index.html"));
  } catch (err) {
    console.error("Root route error:", err);
    res.status(500).send("Server error");
  }
});

// All other routes serve the React app (client-side routing)
app.use((_, res) => {
  res.set('Cache-Control', 'no-store').sendFile(path.join(CLIENT_BUILD, "index.html"));
});

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("MongoDB connected");
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error("MongoDB connection error:", err);
    process.exit(1);
  });
