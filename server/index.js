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
const { isValidShopDomain } = require("./utils/shopDomain");
const rateLimit = require("./middleware/rateLimit");
const log = require("./utils/logger");
const {
  requestId, apiNotFound, errorHandler, installProcessGuards,
} = require("./middleware/errorHandler");

// Must be installed before anything else can throw.
installProcessGuards();

const app = express();
app.use(requestId);
app.set("trust proxy", 1); // required for Railway/Render — enables correct IP and HTTPS detection
const PORT = process.env.PORT || 3001;
const CLIENT_BUILD = path.join(__dirname, "../client/build");

// Webhooks need raw body — mount before json parser
app.use("/webhooks", express.raw({ type: "application/json" }), webhookRoutes);

app.use(express.json());

// Widget API + Analytics tracking — called from Shopify storefronts, allow any
// origin. These are unauthenticated and hit the database on every request, so
// they're rate limited per IP to keep a script from running up the DB bill.
// A busy product page fires a handful of calls per visitor, so these ceilings
// are far above real traffic while still capping abuse.
app.use("/api/widget", cors({ origin: "*" }), rateLimit({ max: 120, keyPrefix: 'widget' }), widgetRoutes);
app.use("/api/analytics", cors({ origin: "*" }), rateLimit({ max: 240, keyPrefix: 'analytics' }), analyticsRoutes);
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
  // No shop (or a bogus one): show a neutral landing page with an install form.
  // This used to hard-code a single dev store, which every merchant who reached
  // the app URL directly would have been pointed at.
  if (!isValidShopDomain(shop)) {
    return res.status(shop ? 400 : 200).send(`<!DOCTYPE html>
<html><head><title>BundleBoost</title><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;background:#f6f6f7;text-align:center;gap:12px;padding:20px">
  <p style="font-size:17px;font-weight:700;color:#202223">Open BundleBoost from your Shopify admin</p>
  <p style="color:#6d7175;font-size:13px;max-width:420px">This app runs inside the Shopify admin. Enter your store domain to install or open it.</p>
  <form action="/auth" method="get" style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;justify-content:center">
    <input name="shop" required placeholder="your-store.myshopify.com"
      pattern="[a-zA-Z0-9][a-zA-Z0-9-]*\\.myshopify\\.com"
      style="padding:10px 12px;border:1px solid #c9cccf;border-radius:6px;font-size:14px;min-width:260px" />
    <button type="submit" style="background:#008060;color:#fff;padding:10px 20px;border:none;border-radius:6px;font-size:14px;font-weight:600;cursor:pointer">Install →</button>
  </form>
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

// Unmatched API/webhook paths get a JSON 404 rather than the React shell.
app.use(apiNotFound);

// All other routes serve the React app (client-side routing)
app.use((_, res) => {
  res.set('Cache-Control', 'no-store').sendFile(path.join(CLIENT_BUILD, "index.html"));
});

// Must be registered last — Express only treats 4-arg middleware as the error handler.
app.use(errorHandler);

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    log.info("MongoDB connected");
    app.listen(PORT, () => log.info("Server started", { port: PORT, env: process.env.NODE_ENV || "development" }));
  })
  .catch((err) => {
    log.error("MongoDB connection failed — exiting", { err });
    process.exit(1);
  });
