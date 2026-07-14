const express = require('express');
const axios   = require('axios');
const Shop    = require('../models/Shop');
const verifySession = require('../middleware/verifySession');

const router = express.Router();

router.get('/settings', verifySession, async (req, res) => {
  const shop = await Shop.findOne({ shopDomain: req.shopDomain });
  res.json({ currency: shop?.currency || 'USD' });
});

const DEFAULT_CUSTOMIZATION = {
  bgType: 'transparent', bgColor: '#FFFFFF',
  borderColor: '#CBCBCB', borderWidth: 1, borderRadius: 8,
  buttonBgColor: '#262626', buttonTextColor: '#FFFFFF',
  textColor: '#191919', fontFamily: '', fontSize: 14,
  variantBgColor: '#fafafa', variantBorderColor: '#EBEBEB',
  badgeEnabled: false, badgeBgColor: '#008060', badgeTextColor: '#FFFFFF',
  customCss: '', customJs: '',
};

router.get('/customization', verifySession, async (req, res) => {
  const shop = await Shop.findOne({ shopDomain: req.shopDomain });
  res.json({ customization: shop?.customization || DEFAULT_CUSTOMIZATION });
});

router.put('/customization', verifySession, async (req, res) => {
  const updates = { ...DEFAULT_CUSTOMIZATION, ...req.body };
  await Shop.findOneAndUpdate(
    { shopDomain: req.shopDomain },
    { $set: { customization: updates } }
  );
  res.json({ ok: true, customization: updates });
});

// GET /api/shop/debug?shop= — diagnostic: shows stored scope + tests products access
router.get('/debug', async (req, res) => {
  const shopDomain = req.query.shop || req.session?.shopDomain;
  if (!shopDomain) return res.status(400).json({ error: 'Missing shop param' });

  const shopRecord = await Shop.findOne({ shopDomain });
  if (!shopRecord) return res.status(404).json({ error: 'Shop not found in DB' });

  const { accessToken, scope, isActive } = shopRecord;
  const result = {
    shopDomain,
    isActive,
    storedScope: scope,
    hasReadProducts: scope?.includes('read_products'),
    tokenPrefix: accessToken?.substring(0, 8) + '...',
  };

  // Test products API live
  try {
    await axios.get(`https://${shopDomain}/admin/api/2025-01/products.json`, {
      headers: { 'X-Shopify-Access-Token': accessToken },
      params: { limit: 1, fields: 'id,title' },
    });
    result.productsApiOk = true;
  } catch (e) {
    result.productsApiOk  = false;
    result.productsStatus = e.response?.status;
    result.productsError  = e.response?.data;
  }

  res.json(result);
});

// POST /api/shop/deactivate?shop= — marks shop inactive so next / visit triggers full reinstall
router.post('/deactivate', async (req, res) => {
  const shopDomain = req.query.shop || req.session?.shopDomain;
  if (!shopDomain) return res.status(400).json({ error: 'Missing shop param' });
  await Shop.updateOne({ shopDomain }, { isActive: false });
  res.json({ ok: true, shopDomain });
});

// POST /api/shop/install-widget — try to auto-install ScriptTag; return status + manual snippet
router.post('/install-widget', verifySession, async (req, res) => {
  const { installScriptTag } = require('../controllers/scriptTag');
  const shop = req.shopDomain;
  const appUrl = process.env.APP_URL;
  const scriptSrc = `${appUrl}/widget/bundle-widget.js`;

  let autoInstalled = false;
  let autoError     = null;

  try {
    await installScriptTag(shop, req.accessToken, appUrl);
    autoInstalled = true;
  } catch (e) {
    autoError = e.message;
  }

  res.json({
    autoInstalled,
    autoError,
    manualSnippet: `<script src="${scriptSrc}" data-shop="{{ shop.permanent_domain }}" defer></script>`,
    instructions: 'Paste the snippet above just before </body> in your theme.liquid file (Online Store → Themes → Edit code → theme.liquid).',
  });
});

module.exports = router;
