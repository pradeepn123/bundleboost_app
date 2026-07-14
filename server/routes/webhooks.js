const express = require("express");
const crypto = require("crypto");
const Shop = require("../models/Shop");
const Bundle = require("../models/Bundle");

const router = express.Router();

function verifyWebhookHmac(req) {
  const hmac = req.headers["x-shopify-hmac-sha256"];
  const digest = crypto
    .createHmac("sha256", process.env.SHOPIFY_API_SECRET)
    .update(req.body)
    .digest("base64");
  return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(hmac));
}

// POST /webhooks/app/uninstalled
router.post("/app/uninstalled", async (req, res) => {
  if (!verifyWebhookHmac(req)) {
    return res.status(401).send("Unauthorized");
  }

  const shopDomain = req.headers["x-shopify-shop-domain"];

  try {
    await Shop.findOneAndUpdate({ shopDomain }, { isActive: false });
    await Bundle.updateMany({ shopDomain }, { isActive: false });
    console.log(`App uninstalled for ${shopDomain}`);
    res.status(200).send("OK");
  } catch (err) {
    console.error("Uninstall webhook error:", err.message);
    res.status(500).send("Error");
  }
});

// POST /webhooks/shop/redact  (GDPR — required by Shopify)
router.post("/shop/redact", async (req, res) => {
  if (!verifyWebhookHmac(req)) return res.status(401).send("Unauthorized");
  const shopDomain = req.headers["x-shopify-shop-domain"];
  try {
    await Shop.findOneAndDelete({ shopDomain });
    await Bundle.deleteMany({ shopDomain });
    console.log(`Shop data erased: ${shopDomain}`);
    res.status(200).send("OK");
  } catch (err) {
    console.error("Shop redact error:", err.message);
    res.status(500).send("Error");
  }
});

// POST /webhooks/customers/redact  (GDPR)
router.post("/customers/redact", (req, res) => {
  if (!verifyWebhookHmac(req)) return res.status(401).send("Unauthorized");
  console.log("Customer redact request:", req.headers["x-shopify-shop-domain"]);
  res.status(200).send("OK");
});

// POST /webhooks/customers/data_request  (GDPR)
router.post("/customers/data_request", (req, res) => {
  if (!verifyWebhookHmac(req)) return res.status(401).send("Unauthorized");
  console.log("Customer data request:", req.headers["x-shopify-shop-domain"]);
  res.status(200).send("OK");
});

module.exports = router;
