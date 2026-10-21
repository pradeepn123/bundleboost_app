const mongoose = require('mongoose');
const express = require('express');
const Analytics = require('../models/Analytics');
const Bundle = require('../models/Bundle');
const verifySession = require('../middleware/verifySession');
const { isValidShopDomain } = require('../utils/shopDomain');

const router = express.Router();

// Events the storefront widget is allowed to report. `purchase` is deliberately
// excluded: it carries revenue, so it may only be created by the HMAC-verified
// orders/paid webhook. Accepting it here let anyone POST fake revenue for any
// shop and inflate the merchant's reported numbers.
const PUBLIC_EVENTS = ['widget_view', 'add_to_cart', 'tier_select'];

// Public — track events from storefront widget
router.post('/track', async (req, res) => {
  const { shop, bundleId, bundleTitle, event, quantity, discountSaved, variant } = req.body;

  if (!isValidShopDomain(shop) || !PUBLIC_EVENTS.includes(event)) {
    return res.status(400).json({ success: false });
  }

  try {
    // Only record against a bundle that really belongs to this shop, so one
    // store's traffic can't be written onto another's reports.
    let verifiedBundleId;
    if (bundleId && mongoose.isValidObjectId(bundleId)) {
      const owned = await Bundle.exists({ _id: bundleId, shopDomain: shop });
      if (!owned) return res.status(400).json({ success: false });
      verifiedBundleId = bundleId;
    }

    const num = (v, max) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
    };

    await Analytics.create({
      shop,
      bundleId: verifiedBundleId,
      bundleTitle: typeof bundleTitle === 'string' ? bundleTitle.slice(0, 200) : undefined,
      event,
      quantity: num(quantity, 1000),
      discountSaved: num(discountSaved, 1e6),
      variant: (variant === 'A' || variant === 'B') ? variant : undefined,
    });

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// Protected — analytics summary with current + previous period + daily series
router.get('/summary', verifySession, async (req, res) => {
  const shop = req.shopDomain;
  const days = parseInt(req.query.days) || 30;

  const now = Date.now();
  const since     = new Date(now - days * 24 * 60 * 60 * 1000);
  const prevSince = new Date(now - 2 * days * 24 * 60 * 60 * 1000);

  try {
    const [
      views, cartAdds, purchases, revenueAgg,
      prevViews, prevCartAdds, prevPurchases, prevRevenueAgg,
      topBundles, dailyRevenueSeries, dailyViewsSeries, dailyStats,
    ] = await Promise.all([
      // ── Current period ────────────────────────────────────────────────────
      Analytics.countDocuments({ shop, event: 'widget_view',  date: { $gte: since } }),
      Analytics.countDocuments({ shop, event: 'add_to_cart',  date: { $gte: since } }),
      Analytics.countDocuments({ shop, event: 'purchase',     date: { $gte: since } }),
      Analytics.aggregate([
        { $match: { shop, event: 'purchase', date: { $gte: since } } },
        { $group: { _id: null, total: { $sum: '$revenue' }, saved: { $sum: '$discountSaved' } } },
      ]),

      // ── Previous period (for % change) ────────────────────────────────────
      Analytics.countDocuments({ shop, event: 'widget_view', date: { $gte: prevSince, $lt: since } }),
      Analytics.countDocuments({ shop, event: 'add_to_cart', date: { $gte: prevSince, $lt: since } }),
      Analytics.countDocuments({ shop, event: 'purchase',    date: { $gte: prevSince, $lt: since } }),
      Analytics.aggregate([
        { $match: { shop, event: 'purchase', date: { $gte: prevSince, $lt: since } } },
        { $group: { _id: null, total: { $sum: '$revenue' } } },
      ]),

      // ── Top bundles ───────────────────────────────────────────────────────
      Analytics.aggregate([
        { $match: { shop, event: 'purchase', date: { $gte: since } } },
        { $group: { _id: '$bundleTitle', sales: { $sum: '$quantity' }, revenue: { $sum: '$revenue' } } },
        { $sort: { revenue: -1 } },
        { $limit: 5 },
      ]),

      // ── Daily revenue series (for chart) ──────────────────────────────────
      Analytics.aggregate([
        { $match: { shop, event: 'purchase', date: { $gte: since } } },
        { $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          revenue: { $sum: '$revenue' },
        }},
        { $sort: { _id: 1 } },
      ]),

      // ── Daily views series (for chart) ────────────────────────────────────
      Analytics.aggregate([
        { $match: { shop, event: 'widget_view', date: { $gte: since } } },
        { $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          count: { $sum: 1 },
        }},
        { $sort: { _id: 1 } },
      ]),

      // ── Daily activity table ──────────────────────────────────────────────
      Analytics.aggregate([
        {
          $match: {
            shop,
            event: { $in: ['add_to_cart', 'purchase'] },
            date: { $gte: new Date(now - 7 * 24 * 60 * 60 * 1000) },
          },
        },
        {
          $group: {
            _id: {
              date:  { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
              event: '$event',
            },
            count:   { $sum: 1 },
            revenue: { $sum: '$revenue' },
          },
        },
        { $sort: { '_id.date': -1 } },
        { $limit: 20 },
      ]),
    ]);

    const revenue     = revenueAgg[0]?.total     || 0;
    const prevRevenue = prevRevenueAgg[0]?.total  || 0;
    const conversionRate = views > 0 ? ((cartAdds / views) * 100).toFixed(1) : 0;
    const prevConversionRate = prevViews > 0 ? ((prevCartAdds / prevViews) * 100).toFixed(1) : 0;

    res.json({
      success: true,
      summary: {
        // Current
        views, cartAdds, purchases, revenue,
        discountSaved: revenueAgg[0]?.saved || 0,
        conversionRate,
        // Previous (for % change badges)
        prevViews, prevCartAdds, prevPurchases, prevRevenue, prevConversionRate,
        // Chart series
        dailyRevenueSeries: dailyRevenueSeries.map(d => ({ date: d._id, value: d.revenue })),
        dailyViewsSeries:   dailyViewsSeries.map(d => ({ date: d._id, value: d.count })),
        // Tables
        topBundles,
        dailyStats,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
