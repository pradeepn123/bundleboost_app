const express = require("express");
const crypto = require("crypto");
const Shop = require("../models/Shop");
const Bundle = require("../models/Bundle");
const Analytics = require("../models/Analytics");
const { verifyWebhookHmac } = require("../utils/verifyWebhook");

const router = express.Router();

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

        // Lifetime counters shown on the bundle list. This is the only place
        // they're incremented — the public /track endpoint can't be trusted
        // with revenue, so purchases are counted solely from this signed webhook.
        await Bundle.updateOne(
          { _id: bundleId, shopDomain },
          { $inc: { totalSales: item.quantity || 1, totalRevenue: revenue } }
        );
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

// POST /webhooks/app-subscriptions/update — keeps the stored plan in sync when a
// merchant cancels, downgrades, or their subscription expires/is declined.
// Without this a cancelled shop would keep its paid bundle limit indefinitely.
router.post("/app-subscriptions/update", async (req, res) => {
  if (!verifyWebhookHmac(req)) return res.status(401).send("Unauthorized");
  const shopDomain = req.headers["x-shopify-shop-domain"];

  try {
    const payload = JSON.parse(req.body);
    const sub = payload.app_subscription || payload;
    const status = String(sub.status || '').toUpperCase();

    // Anything other than an active (or still-trialling) subscription means the
    // shop is no longer entitled to a paid tier.
    if (!['ACTIVE', 'ACCEPTED'].includes(status)) {
      await Shop.findOneAndUpdate(
        { shopDomain },
        { plan: 'free', billingChargeId: null }
      );
      console.log(`[BundleBoost] Subscription ${status} — ${shopDomain} moved to free`);
    }
    res.status(200).send("OK");
  } catch (err) {
    console.error("app_subscriptions/update webhook error:", err.message);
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
