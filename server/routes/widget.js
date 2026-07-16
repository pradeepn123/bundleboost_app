const express = require('express');
const Bundle = require('../models/Bundle');
const Shop = require('../models/Shop');

const router = express.Router();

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

    // Try to find bundles for this specific product first,
    // fall back to all active bundles if none match (products array may be empty)
    let bundles = [];
    if (productId) {
      bundles = await Bundle.find({
        shopDomain: shop,
        isActive: true,
        'products.productId': productId,
      }).sort({ createdAt: -1 });
    }
    if (!bundles.length) {
      bundles = await Bundle.find({ shopDomain: shop, isActive: true }).sort({ createdAt: -1 });
    }

    const shapeProduct = (p) => ({
      productId: p.productId,
      variantId:  p.variantId,
      title:      p.title,
      price:      p.price,
      quantity:   p.quantity || 1,
      image:      p.image || '',
    });

    const shaped = bundles.map((b) => ({
      _id: b._id,
      name: b.name,
      title: b.name,
      bundleType: b.bundleType,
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
      products: (b.products || []).map(shapeProduct),
      // BOGO-specific
      triggerProducts:   (b.triggerProducts || []).map(shapeProduct),
      rewardProducts:    (b.rewardProducts || []).map(shapeProduct),
      bogoDiscountType:  b.bogoDiscountType,
      bogoDiscountValue: b.bogoDiscountValue,
      bogoSelRule:       b.bogoSelRule,
      bogoDisplayTitle:  b.bogoDisplayTitle,
      bogoSubtitle:      b.bogoSubtitle,
    }));

    res.json({ success: true, bundles: shaped });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;