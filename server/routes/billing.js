const express = require('express');
const { createCharge, activateCharge, PLANS } = require('../controllers/billing');
const verifySession = require('../middleware/verifySession');
const Shop = require('../models/Shop');

const router = express.Router();

// GET — return all plans info (public, no auth needed)
router.get('/plans', (req, res) => {
  res.json({ success: true, plans: PLANS });
});

// POST — merchant selects a plan, create charge and redirect
router.post('/select', verifySession, async (req, res) => {
  const { plan } = req.body;

  if (!plan || !PLANS[plan]) {
    return res.status(400).json({ success: false, error: 'Invalid plan' });
  }

  if (plan === 'free') {
    await Shop.findOneAndUpdate(
      { shopDomain: req.shopDomain },
      { plan: 'free', billingChargeId: null }
    );
    return res.json({ success: true, plan: 'free', redirectUrl: null });
  }

  try {
    const charge = await createCharge(
      req.shopDomain,
      req.accessToken,
      plan,
      process.env.APP_URL
    );

    res.json({
      success: true,
      confirmationUrl: charge.confirmation_url,
      chargeId: charge.id,
    });
  } catch (err) {
    const shopifyErr = err.response?.data;
    console.error('Billing error:', err.message, shopifyErr || '');
    const detail = shopifyErr?.errors
      ? JSON.stringify(shopifyErr.errors)
      : err.message;
    res.status(500).json({ success: false, error: 'Failed to create charge', detail });
  }
});

// GET — Shopify redirects here after merchant approves/declines
router.get('/callback', async (req, res) => {
  const { shop, plan, charge_id } = req.query;

  if (!shop || !charge_id) {
    return res.redirect(`${process.env.APP_URL}?billing=cancelled`);
  }

  try {
    const shopRecord = await Shop.findOne({ shopDomain: shop });
    if (!shopRecord) throw new Error('Shop not found');

    await activateCharge(shop, shopRecord.accessToken, charge_id);

    await Shop.findOneAndUpdate(
      { shopDomain: shop },
      { plan, billingChargeId: charge_id }
    );

    console.log(`✅ Plan activated: ${plan} for ${shop}`);

    res.redirect(
      `https://${shop}/admin/apps/${process.env.SHOPIFY_API_KEY}?billing=success&plan=${plan}`
    );
  } catch (err) {
    console.error('Billing callback error:', err.message);
    res.redirect(
      `https://${shop}/admin/apps/${process.env.SHOPIFY_API_KEY}?billing=error`
    );
  }
});

module.exports = router;
