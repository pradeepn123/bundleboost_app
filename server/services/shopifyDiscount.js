const axios = require('axios');

const API_VERSION = '2025-01';

function shopifyHeaders(accessToken) {
  return { 'X-Shopify-Access-Token': accessToken };
}

// Delete an existing price rule (and all its codes) by ID
async function deletePriceRule(shop, accessToken, priceRuleId) {
  if (!priceRuleId) return;
  try {
    await axios.delete(
      `https://${shop}/admin/api/${API_VERSION}/price_rules/${priceRuleId}.json`,
      { headers: shopifyHeaders(accessToken) }
    );
  } catch (e) {
    // 404 = already gone, ignore
    if (e.response?.status !== 404) {
      console.warn('[BundleBoost] Could not delete price rule', priceRuleId, e.message);
    }
  }
}

// Create one Shopify price rule + discount code for a single discount tier.
// Scoped to the bundle's own products (`entitled_product_ids`) so the code never
// discounts unrelated items in the customer's cart. For fixed bundles with
// `discountScope: 'specific'`, it narrows further to just `discountProductIds`
// ("Apply discount to specific products only" in the admin).
// Returns { priceRuleId, discountCode } or null on failure.
async function createDiscountForTier(shop, accessToken, bundle, tier, tierIndex) {
  const value = tier.discountType === 'percentage'
    ? `-${tier.discountValue}.0`
    : `-${tier.discountValue}.0`;

  const allProductIds = (bundle.products || [])
    .map((p) => parseInt(p.productId, 10))
    .filter(Boolean);
  const targetProductIds = (bundle.bundleType === 'fixed'
    && bundle.discountScope === 'specific'
    && bundle.discountProductIds?.length)
    ? bundle.discountProductIds.map((id) => parseInt(id, 10)).filter(Boolean)
    : allProductIds;

  const priceRulePayload = {
    title: `BundleBoost-${bundle._id}-T${tierIndex}`,
    value_type: tier.discountType === 'percentage' ? 'percentage' : 'fixed_amount',
    value,
    customer_selection: 'all',
    target_type: 'line_item',
    ...(targetProductIds.length
      ? { target_selection: 'entitled', entitled_product_ids: targetProductIds }
      : { target_selection: 'all' }),
    allocation_method: 'across',
    starts_at: new Date(0).toISOString(), // epoch = always active
    prerequisite_quantity_range: { greater_than_or_equal_to: tier.quantity },
  };

  try {
    const ruleRes = await axios.post(
      `https://${shop}/admin/api/${API_VERSION}/price_rules.json`,
      { price_rule: priceRulePayload },
      { headers: shopifyHeaders(accessToken) }
    );
    const priceRuleId = ruleRes.data.price_rule.id;

    // Code: BB-<first8ofBundleId>-T<index>  (max 255 chars, all caps)
    const code = `BB-${bundle._id.toString().slice(0, 8).toUpperCase()}-T${tierIndex}`;

    await axios.post(
      `https://${shop}/admin/api/${API_VERSION}/price_rules/${priceRuleId}/discount_codes.json`,
      { discount_code: { code } },
      { headers: shopifyHeaders(accessToken) }
    );

    return { priceRuleId, discountCode: code };
  } catch (e) {
    console.error('[BundleBoost] Failed to create discount for tier', tierIndex, e.response?.data || e.message);
    return null;
  }
}

// Create a Shopify "Buy X Get Y" price rule: buying the trigger product(s)
// entitles the reward product(s) to a discount (free / percentage / fixed).
// Returns { priceRuleId, discountCode } or null on failure.
async function createBogoDiscount(shop, accessToken, bundle) {
  const triggerIds = (bundle.triggerProducts || []).map((p) => parseInt(p.productId, 10)).filter(Boolean);
  const rewardIds = (bundle.rewardProducts || []).map((p) => parseInt(p.productId, 10)).filter(Boolean);
  if (!triggerIds.length || !rewardIds.length) return null;

  const valueType = bundle.bogoDiscountType === 'fixed' ? 'fixed_amount' : 'percentage';
  const value = bundle.bogoDiscountType === 'free'
    ? '-100.0'
    : `-${bundle.bogoDiscountValue}.0`;

  const priceRulePayload = {
    title: `BundleBoost-BOGO-${bundle._id}`,
    value_type: valueType,
    value,
    customer_selection: 'all',
    target_type: 'line_item',
    target_selection: 'entitled',
    allocation_method: 'each',
    entitled_product_ids: rewardIds,
    prerequisite_product_ids: triggerIds,
    prerequisite_to_entitlement_quantity_ratio: { prerequisite_quantity: 1, entitlement_quantity: 1 },
    starts_at: new Date(0).toISOString(),
  };

  try {
    const ruleRes = await axios.post(
      `https://${shop}/admin/api/${API_VERSION}/price_rules.json`,
      { price_rule: priceRulePayload },
      { headers: shopifyHeaders(accessToken) }
    );
    const priceRuleId = ruleRes.data.price_rule.id;

    const code = `BB-${bundle._id.toString().slice(0, 8).toUpperCase()}-BOGO`;

    await axios.post(
      `https://${shop}/admin/api/${API_VERSION}/price_rules/${priceRuleId}/discount_codes.json`,
      { discount_code: { code } },
      { headers: shopifyHeaders(accessToken) }
    );

    return { priceRuleId, discountCode: code };
  } catch (e) {
    console.error('[BundleBoost] Failed to create BOGO discount', e.response?.data || e.message);
    return null;
  }
}

// Sync all discount codes for a bundle:
// - Deletes old price rules stored in bundle.priceRules
// - Creates new ones for every tier (or one BOGO rule for bundleType 'bogo')
// Returns the new priceRules array: [{ tierIndex, priceRuleId, discountCode }]
async function syncBundleDiscounts(shop, accessToken, bundle) {
  // Delete existing price rules first
  const existingRules = bundle.priceRules || [];
  await Promise.all(
    existingRules.map((r) => deletePriceRule(shop, accessToken, r.priceRuleId))
  );

  if (bundle.bundleType === 'bogo') {
    const result = await createBogoDiscount(shop, accessToken, bundle);
    return result ? [{ tierIndex: 0, ...result }] : [];
  }

  const tiers = bundle.discountTiers || [];
  const results = await Promise.all(
    tiers.map((tier, i) => createDiscountForTier(shop, accessToken, bundle, tier, i))
  );

  return results
    .map((r, i) => r ? { tierIndex: i, ...r } : null)
    .filter(Boolean);
}

module.exports = { syncBundleDiscounts, deletePriceRule };
