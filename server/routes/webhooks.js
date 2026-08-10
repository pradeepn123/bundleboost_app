const express = require("express");
const crypto = require("crypto");
const Shop = require("../models/Shop");
const Bundle = require("../models/Bundle");
const Analytics = require("../models/Analytics");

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

// POST /webhooks/orders/paid — records a `purchase` analytics event for each
// bundle line item, matched via the `_bundle_id` cart property the storefront
// widget attaches when adding a bundle to cart.
router.post("/orders/paid", async (req, res) => {
  if (!verifyWebhookHmac(req)) return res.status(401).send("Unauthorized");
  const shopDomain = req.headers["x-shopify-shop-domain"];

  try {
    const order = JSON.parse(req.body);
    const lineItems = order.line_items || [];

    for (const item of lineItems) {
      try {
        const props = {};
        (item.properties || []).forEach((p) => { props[p.name] = p.value; });
        const bundleId = props["_bundle_id"];
        if (!bundleId) continue;

        const price    = parseFloat(item.price) || 0;
        const discount = parseFloat(item.total_discount) || 0;
        const revenue  = Math.max(0, price * item.quantity - discount);

        await Analytics.create({
          shop: shopDomain,
          bundleId,
          bundleTitle: props["_bundle"] || item.title,
          event: "purchase",
          quantity: item.quantity,
          revenue,
          discountSaved: discount,
          variant: (props["_ab_variant"] === "A" || props["_ab_variant"] === "B") ? props["_ab_variant"] : undefined,
        });
      } catch (itemErr) {
        console.error("[BundleBoost] orders/paid line item error:", itemErr.message);
      }
    }

    res.status(200).send("OK");
  } catch (err) {
    console.error("Orders/paid webhook error:", err.message);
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
