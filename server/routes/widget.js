const express = require('express');
const axios = require('axios');
const Bundle = require('../models/Bundle');
const Shop = require('../models/Shop');
const ABTest = require('../models/ABTest');
const { resolveTypeSettings } = require('../utils/customization');

const router = express.Router();
const API_VERSION = '2025-01';

// Fetches a product's full variant list from Shopify (used for the storefront
// variant picker — only called for bundles with variantsAllowed).
async function fetchProductVariants(shop, accessToken, productId) {
  try {
    const { data } = await axios.get(
      `https://${shop}/admin/api/${API_VERSION}/products/${productId}.json`,
      { headers: { 'X-Shopify-Access-Token': accessToken }, params: { fields: 'id,images,variants' } }
    );
    const images = data.product?.images || [];
    return (data.product?.variants || []).map((v) => ({
      id: String(v.id),
      title: v.title,
      price: parseFloat(v.price),
      compareAtPrice: v.compare_at_price ? parseFloat(v.compare_at_price) : null,
      available: v.inventory_policy === 'continue' || v.inventory_quantity > 0,
      image: (images.find((img) => img.id === v.image_id) || images[0] || {}).src || null,
    }));
  } catch (e) {
    console.error('[BundleBoost] Failed to fetch variants for product', productId, e.response?.data || e.message);
    return [];
  }
}

// Public endpoint — no session required (called from storefront)
router.get('/bundles', async (req, res) => {
  const { shop, productId } = req.query;

  if (!shop) {
    return res.status(400).json({ success: false, error: 'shop is required' });
  }

  try {
    const shopRecord = await Shop.findOne({ shopDomain: shop, isActive: true });
    if (!shopRecord) {
      return res.status(404).json({ success: false, bundles: [] });
    }

    // Only show bundles whose scheduled active window (if any) includes now.
    const now = new Date();
    const dateFilter = {
      $and: [
        { $or: [{ startAt: { $exists: false } }, { startAt: null }, { startAt: { $lte: now } }] },
        { $or: [{ endAt: { $exists: false } }, { endAt: null }, { endAt: { $gte: now } }] },
      ],
    };

    // Try to find bundles for this specific product first,
    // fall back to all active bundles if none match (products array may be empty)
    let bundles = [];
    if (productId) {
      bundles = await Bundle.find({
        shopDomain: shop,
        isActive: true,
        'products.productId': productId,
        ...dateFilter,
      }).sort({ createdAt: -1 });
    }
    if (!bundles.length) {
      bundles = await Bundle.find({ shopDomain: shop, isActive: true, ...dateFilter }).sort({ createdAt: -1 });
    }

    // Running A/B tests for these bundles, keyed by bundleId — the storefront
    // uses this to bucket the visitor and render the right variant.
    const runningTests = await ABTest.find({
      shopDomain: shop,
      status: 'running',
      bundleId: { $in: bundles.map((b) => b._id) },
    });
    const testByBundle = {};
    runningTests.forEach((t) => { testByBundle[t.bundleId.toString()] = t; });

    const shapeProduct = (p) => ({
      productId: p.productId,
      variantId:  p.variantId,
      title:      p.title,
      price:      p.price,
      quantity:   p.quantity || 1,
      image:      p.image || '',
    });

    const shaped = await Promise.all(bundles.map(async (b) => {
      const products = (b.products || []).map(shapeProduct);
      const test = testByBundle[b._id.toString()];

      // Enrich with each product's full variant list so the storefront can
      // render a real dropdown/swatch picker instead of the one fixed variant.
      if (b.variantsAllowed && products.length) {
        await Promise.all(products.map(async (p) => {
          p.variants = await fetchProductVariants(shop, shopRecord.accessToken, p.productId);
        }));
      }

      return {
        _id: b._id,
        name: b.displayTitle || b.name,
        title: b.displayTitle || b.name,
        bundleType: b.bundleType,
        heroProductId: b.heroProductId || '',
        discountCode: b.discountCode || null,
        priceRules: (b.priceRules || []).map((r) => ({
          tierIndex: r.tierIndex,
          discountCode: r.discountCode,
        })),
        discountTiers: b.bundleType === 'bogo'
          ? []
          : (b.discountTiers?.length
            ? b.discountTiers
            : [{ quantity: 2, discountType: 'percentage', discountValue: 10 }]),
        products,
        // Advanced settings
        variantsAllowed:     b.variantsAllowed || false,
        variantSelector:     b.variantSelector || 'dropdown',
        discountLabel:       b.discountLabel || 'BUNDLE',
        showPricePerItem:    b.showPricePerItem || false,
        hideCompareAtPrice:  b.hideCompareAtPrice || false,
        // BOGO-specific
        triggerProducts:   (b.triggerProducts || []).map(shapeProduct),
        rewardProducts:    (b.rewardProducts || []).map(shapeProduct),
        bogoDiscountType:  b.bogoDiscountType,
        bogoDiscountValue: b.bogoDiscountValue,
        bogoSelRule:       b.bogoSelRule,
        bogoDisplayTitle:  b.bogoDisplayTitle,
        bogoSubtitle:      b.bogoSubtitle,
        // A/B test — present only when one is currently running for this bundle
        abTest: test ? {
          id: test._id,
          trafficSplitB: test.trafficSplitB,
          variant: test.variant,
        } : null,
        // Widget appearance settings for this specific bundle type
        customization: resolveTypeSettings(shopRecord.customization, b.bundleType),
      };
    }));

    res.json({ success: true, bundles: shaped });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;