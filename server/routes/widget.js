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

    // Only return bundles that genuinely include this product — no fallback to
    // "any active bundle." That fallback used to exist as a safety net for bundles
    // with an empty `products` array, but now that products are always synced
    // correctly (including BOGO, via triggerProducts), showing an unrelated bundle
    // on a product page it has nothing to do with is just wrong, not a safety net.
    // A bundle qualifies either because it explicitly lists this product, or
    // because the merchant set it to apply to every product in the shop. The
    // "all products" case used to be invisible: those bundles save an empty
    // `products` array, so a productId-only match never found them.
    let bundles = [];
    if (productId) {
      bundles = await Bundle.find({
        shopDomain: shop,
        isActive: true,
        $or: [
          { 'products.productId': productId },
          // Volume/mix bundles record "every product" as appliesToType; BOGO
          // records the same intent as triggerType. Both were invisible before,
          // since they save no products to match a product id against.
          { appliesToType: 'all' },
          { bundleType: 'bogo', triggerType: 'all' },
        ],
        ...dateFilter,
      }).sort({ createdAt: -1 });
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
      handle:     p.handle || '',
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

      // When the merchant's chosen "hero" image is a locally-uploaded image
      // (not one of the bundle's own products), there's nothing in `products`
      // for the widget to show it next to — send its URL directly so the
      // widget can render it as a banner instead.
      const heroKey = (b.mediaProductIds || [])[0] || '';
      const heroUpload = heroKey.startsWith('upload:')
        ? (b.customMedia || []).find((m) => `upload:${m.id}` === heroKey)
        : null;

      return {
        _id: b._id,
        name: b.displayTitle || b.name,
        title: b.displayTitle || b.name,
        bundleType: b.bundleType,
        heroProductId: b.heroProductId || '',
        heroImageUrl: heroUpload?.url || '',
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
        // Fixed bundle: which products the discount applies to ("Discount application")
        discountScope:      b.discountScope || 'bundle',
        discountProductIds: b.discountProductIds || [],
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
        bogoPreselectedId: b.bogoPreselectedId || '',
        bogoBuyQty:        b.bogoBuyQty || 1,
        bogoGetQty:        b.bogoGetQty || 1,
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