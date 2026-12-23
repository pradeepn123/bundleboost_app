const express = require("express");
const axios = require("axios");
const Bundle = require("../models/Bundle");
const Shop = require("../models/Shop");
const verifySession = require("../middleware/verifySession");
const { PLANS } = require("../controllers/billing");
const { syncBundleDiscounts, deletePriceRule } = require("../services/shopifyDiscount");

// Mix & match stores its products inside `sections`, but the storefront looks
// bundles up by `products.productId`. Flattening the groups into `products`
// keeps that lookup precise — without it the bundle only ever matched via
// "all products", so it appeared on every product page in the shop.
function flattenSectionProducts(sections = []) {
  const seen = new Set();
  const out = [];
  for (const sec of sections) {
    for (const p of (sec.products || [])) {
      if (p?.productId && !seen.has(p.productId)) {
        seen.add(p.productId);
        out.push(p);
      }
    }
  }
  return out;
}

const router = express.Router();
router.use(verifySession);

// GET /api/bundles — list all bundles for this shop
router.get("/", async (req, res) => {
  try {
    const bundles = await Bundle.find({ shopDomain: req.shopDomain }).sort({
      createdAt: -1,
    });
    res.json({ bundles });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bundles — create a new bundle
router.post("/", async (req, res) => {
  const {
    title, name, bundleType, description, products, discountTiers, sections, discountMode, isActive, cartPresentation, discountCode,
    bogoTemplate, triggerType, triggerProducts, rewardProducts, bogoDiscountType, bogoDiscountValue, bogoSelRule, bogoDisplayTitle, bogoSubtitle, bogoPreselectedId, bogoBuyQty, bogoGetQty,
    variantsAllowed, variantSelector, discountLabel, showPricePerItem, hideCompareAtPrice, startAt, endAt,
    displayTitle, heroProductId, mediaProductIds, customMedia, discountScope, discountProductIds, appliesToType,
  } = req.body;
  const bundleName = name || title;
  const isBogo = bundleType === 'bogo';

  if (!bundleName) {
    return res.status(400).json({ error: "Bundle title is required" });
  }
  if (isBogo) {
    if (!triggerProducts?.length) {
      return res.status(400).json({ error: "At least one trigger product is required" });
    }
  } else if (!discountTiers?.length) {
    return res.status(400).json({ error: "At least one discount tier is required" });
  }

  try {
    // ── Plan limit check ──────────────────────────────────────────────────
    const shopRecord = await Shop.findOne({ shopDomain: req.shopDomain });
    const currentPlan = shopRecord?.plan || "free";
    const limit = PLANS[currentPlan]?.bundleLimit ?? 1;
    const existingCount = await Bundle.countDocuments({
      shopDomain: req.shopDomain,
      isActive: true,
    });

    if (existingCount >= limit) {
      return res.status(403).json({
        error: `Plan limit reached. Upgrade to create more bundles.`,
        upgradeRequired: true,
        currentPlan,
        limit,
      });
    }
    // ─────────────────────────────────────────────────────────────────────

    const bundle = await Bundle.create({
      shopDomain: req.shopDomain,
      name: bundleName,
      bundleType: bundleType || "fixed",
      description,
      // For BOGO, `products` mirrors triggerProducts so the storefront widget can
      // match this bundle to the trigger product's page (see server/routes/widget.js).
      products: isBogo
        ? (triggerProducts || [])
        : bundleType === 'mix_match'
          ? flattenSectionProducts(sections)
          : (products || []),
      discountTiers: isBogo ? [] : discountTiers,
      sections: bundleType === 'mix_match' ? (sections || []) : [],
      discountMode: discountMode || 'single',
      discountCode: discountCode || '',
      isActive: isActive !== false,
      cartPresentation: cartPresentation || 'separate',
      ...(isBogo
        ? {
            bogoTemplate, triggerType, triggerProducts, rewardProducts,
            bogoDiscountType, bogoDiscountValue, bogoSelRule, bogoDisplayTitle, bogoSubtitle, bogoPreselectedId, bogoBuyQty, bogoGetQty,
          }
        : {
            displayTitle, heroProductId, mediaProductIds, customMedia,
            appliesToType: appliesToType || 'specific',
            variantsAllowed, variantSelector,
            discountLabel, showPricePerItem, hideCompareAtPrice,
            startAt: startAt || null, endAt: endAt || null,
            discountScope: discountScope || 'bundle',
            discountProductIds: discountScope === 'specific' ? (discountProductIds || []) : [],
          }),
    });

    // Auto-create Shopify price rules + discount codes (non-blocking)
    try {
      const priceRules = await syncBundleDiscounts(req.shopDomain, req.accessToken, bundle);
      bundle.priceRules = priceRules;
      await bundle.save();
    } catch (e) {
      console.warn('[BundleBoost] Discount sync failed (non-fatal):', e.message);
    }

    res.status(201).json(bundle);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/bundles/:id — update a bundle
router.put("/:id", async (req, res) => {
  try {
    const update = { ...req.body };
    // Keep `products` (used by the storefront widget's per-product lookup) in sync
    // with triggerProducts whenever a BOGO bundle's trigger selection changes.
    if (update.bundleType === 'bogo' && update.triggerProducts) {
      update.products = update.triggerProducts;
    }
    if (update.bundleType === 'mix_match' && update.sections) {
      update.products = flattenSectionProducts(update.sections);
    }

    const bundle = await Bundle.findOneAndUpdate(
      { _id: req.params.id, shopDomain: req.shopDomain },
      update,
      { new: true, runValidators: true }
    );
    if (!bundle) return res.status(404).json({ error: "Bundle not found" });

    // Re-sync discount codes whenever tiers change
    try {
      const priceRules = await syncBundleDiscounts(req.shopDomain, req.accessToken, bundle);
      bundle.priceRules = priceRules;
      await bundle.save();
    } catch (e) {
      console.warn('[BundleBoost] Discount sync failed (non-fatal):', e.message);
    }

    res.json(bundle);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/bundles/:id — delete a bundle
router.delete("/:id", async (req, res) => {
  try {
    const bundle = await Bundle.findOneAndDelete({
      _id: req.params.id,
      shopDomain: req.shopDomain,
    });
    if (!bundle) return res.status(404).json({ error: "Bundle not found" });

    // Clean up Shopify price rules
    const rules = bundle.priceRules || [];
    await Promise.all(
      rules.map((r) => deletePriceRule(req.shopDomain, req.accessToken, r.priceRuleId))
    );

    res.json({ message: "Bundle deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/bundles/products — search Shopify products (must be before /:id)
router.get("/products", async (req, res) => {
  const { query } = req.query;
  try {
    const params = { limit: 20, fields: "id,title,handle,variants,image" };
    if (query && query.trim()) params.title = query.trim();

    const response = await axios.get(
      `https://${req.shopDomain}/admin/api/2025-01/products.json`,
      {
        headers: { "X-Shopify-Access-Token": req.accessToken },
        params,
      }
    );
    res.json(response.data.products);
  } catch (err) {
    const status = err.response?.status || 500;
    const shopifyData = err.response?.data;
    console.error('[BundleBoost] Products API error:', {
      status,
      shopDomain: req.shopDomain,
      shopifyData: JSON.stringify(shopifyData),
    });
    if (status === 401 || status === 403) {
      return res.status(403).json({
        error: "REAUTH_REQUIRED",
        message: shopifyData?.errors || shopifyData?.error || "The app needs re-authorization to read products.",
      });
    }
    res.status(status).json({ error: shopifyData?.errors || shopifyData?.error || err.message });
  }
});

// GET /api/bundles/:id — fetch a single bundle (must be after /products)
router.get("/:id", async (req, res) => {
  try {
    const bundle = await Bundle.findOne({ _id: req.params.id, shopDomain: req.shopDomain });
    if (!bundle) return res.status(404).json({ error: "Bundle not found" });
    res.json({ bundle });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
