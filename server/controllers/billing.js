const axios = require('axios');
const Shop = require('../models/Shop');

const PLANS = {
  free: {
    name: 'Free',
    price: 0,
    bundleLimit: 1,
    features: ['1 active bundle', 'Basic volume discounts', 'Widget on storefront'],
  },
  starter: {
    name: 'Starter',
    price: 14.99,
    bundleLimit: 10,
    trialDays: 7,
    features: ['10 active bundles', 'BOGO & Mix & Match', 'Volume discounts', 'Analytics'],
  },
  growth: {
    name: 'Growth',
    price: 29.99,
    bundleLimit: 999,
    trialDays: 7,
    features: ['Unlimited bundles', 'AI recommendations', 'A/B testing', 'Priority support'],
  },
};

// Create a recurring charge (subscription)
async function createCharge(shop, accessToken, planKey, appUrl) {
  const plan = PLANS[planKey];
  if (!plan || plan.price === 0) return null;

  const response = await axios.post(
    `https://${shop}/admin/api/2025-01/recurring_application_charges.json`,
    {
      recurring_application_charge: {
        name: `BundleBoost ${plan.name}`,
        price: plan.price,
        return_url: `${appUrl}/auth/billing/callback?shop=${shop}&plan=${planKey}`,
        trial_days: plan.trialDays || 0,
        test: process.env.NODE_ENV !== 'production', // test mode in dev
      },
    },
    { headers: { 'X-Shopify-Access-Token': accessToken } }
  );

  return response.data.recurring_application_charge;
}

// Activate the charge after merchant approves
async function activateCharge(shop, accessToken, chargeId) {
  const response = await axios.post(
    `https://${shop}/admin/api/2025-01/recurring_application_charges/${chargeId}/activate.json`,
    {},
    { headers: { 'X-Shopify-Access-Token': accessToken } }
  );
  return response.data.recurring_application_charge;
}

// Get current active charge
async function getActiveCharge(shop, accessToken) {
  const response = await axios.get(
    `https://${shop}/admin/api/2025-01/recurring_application_charges.json`,
    { headers: { 'X-Shopify-Access-Token': accessToken } }
  );
  const charges = response.data.recurring_application_charges || [];
  return charges.find((c) => c.status === 'active') || null;
}

module.exports = { createCharge, activateCharge, getActiveCharge, PLANS };