const express = require("express");
const ABTest = require("../models/ABTest");
const Bundle = require("../models/Bundle");
const Analytics = require("../models/Analytics");
const verifySession = require("../middleware/verifySession");

const router = express.Router();
router.use(verifySession);

// Computes views/cartAdds/purchases/revenue per variant since the test started.
async function computeStats(shopDomain, bundleId, since, until) {
  const dateFilter = { $gte: since, ...(until ? { $lte: until } : {}) };
  const rows = await Analytics.aggregate([
    {
      $match: {
        shop: shopDomain,
        bundleId: bundleId,
        variant: { $in: ["A", "B"] },
        date: dateFilter,
      },
    },
    {
      $group: {
        _id: { variant: "$variant", event: "$event" },
        count: { $sum: 1 },
        revenue: { $sum: "$revenue" },
      },
    },
  ]);

  const stats = {
    A: { views: 0, cartAdds: 0, purchases: 0, revenue: 0 },
    B: { views: 0, cartAdds: 0, purchases: 0, revenue: 0 },
  };
  for (const r of rows) {
    const v = stats[r._id.variant];
    if (!v) continue;
    if (r._id.event === "widget_view") v.views = r.count;
    if (r._id.event === "add_to_cart") v.cartAdds = r.count;
    if (r._id.event === "purchase") { v.purchases = r.count; v.revenue = r.revenue; }
  }
  for (const v of Object.values(stats)) {
    v.conversionRate = v.views > 0 ? Number(((v.cartAdds / v.views) * 100).toFixed(1)) : 0;
  }
  return stats;
}

// GET /api/bundles/:bundleId/ab-test — latest test (any status) + live stats
router.get("/:bundleId/ab-test", async (req, res) => {
  try {
    const test = await ABTest.findOne({
      shopDomain: req.shopDomain,
      bundleId: req.params.bundleId,
    }).sort({ createdAt: -1 });

    if (!test) return res.json({ test: null });

    const stats = await computeStats(req.shopDomain, test.bundleId, test.startedAt, test.endedAt);
    res.json({ test, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bundles/:bundleId/ab-test — start a new test
router.post("/:bundleId/ab-test", async (req, res) => {
  const { trafficSplitB, variant } = req.body;

  if (!variant || (!variant.displayTitle && variant.discountValue === undefined)) {
    return res.status(400).json({ error: "Variant B needs at least a title or discount change to test against." });
  }

  try {
    const bundle = await Bundle.findOne({ _id: req.params.bundleId, shopDomain: req.shopDomain });
    if (!bundle) return res.status(404).json({ error: "Bundle not found" });

    // Only one running test per bundle at a time.
    const existing = await ABTest.findOne({ bundleId: bundle._id, status: "running" });
    if (existing) return res.status(409).json({ error: "A test is already running for this bundle." });

    const test = await ABTest.create({
      shopDomain: req.shopDomain,
      bundleId: bundle._id,
      trafficSplitB: trafficSplitB || 50,
      variant,
      status: "running",
      startedAt: new Date(),
    });

    res.status(201).json({ test });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bundles/:bundleId/ab-test/stop — end the running test, optionally apply the winner
router.post("/:bundleId/ab-test/stop", async (req, res) => {
  const { applyWinner } = req.body;

  try {
    const test = await ABTest.findOne({
      shopDomain: req.shopDomain,
      bundleId: req.params.bundleId,
      status: "running",
    });
    if (!test) return res.status(404).json({ error: "No running test for this bundle" });

    test.status = "completed";
    test.endedAt = new Date();
    if (applyWinner === "A" || applyWinner === "B") test.winner = applyWinner;
    await test.save();

    if (applyWinner === "B") {
      const bundle = await Bundle.findOne({ _id: test.bundleId, shopDomain: req.shopDomain });
      if (bundle) {
        if (test.variant.displayTitle) bundle.displayTitle = test.variant.displayTitle;
        if (test.variant.discountValue !== undefined && bundle.discountTiers?.[0]) {
          bundle.discountTiers[0].discountType  = test.variant.discountType || bundle.discountTiers[0].discountType;
          bundle.discountTiers[0].discountValue = test.variant.discountValue;
        }
        await bundle.save();
      }
    }

    res.json({ test });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
