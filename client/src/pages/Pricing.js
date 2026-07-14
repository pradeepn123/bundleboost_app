import React, { useState, useEffect } from 'react';
import {
  Page, Card, BlockStack, InlineGrid,
  Text, Button, Badge, List, Banner, Divider,
} from '@shopify/polaris';
import axios from 'axios';

// Use same relative-URL + shop-param pattern as the rest of the app
const shopFromUrl = new URLSearchParams(window.location.search).get('shop');
if (shopFromUrl) localStorage.setItem('bb_shop', shopFromUrl);
const shop = shopFromUrl || localStorage.getItem('bb_shop');

const API = axios.create({ baseURL: '/', withCredentials: true });
API.interceptors.request.use((config) => {
  if (shop) config.params = { ...config.params, shop };
  return config;
});

const PLAN_COLORS = {
  free:    { badge: 'info',    btnVariant: 'secondary' },
  starter: { badge: 'success', btnVariant: 'primary'   },
  growth:  { badge: 'warning', btnVariant: 'primary'   },
};

export default function Pricing() {
  const [plans, setPlans]         = useState({});
  const [loading, setLoading]     = useState(true);
  const [selecting, setSelecting] = useState(null);
  const [banner, setBanner]       = useState(null);
  const [currentPlan, setCurrentPlan] = useState('free');

  useEffect(() => {
    API.get('/auth/billing/plans')
      .then((res) => setPlans(res.data.plans || {}))
      .catch(console.error)
      .finally(() => setLoading(false));

    // Check current plan from URL param (after billing callback)
    const params = new URLSearchParams(window.location.search);
    if (params.get('billing') === 'success') {
      const plan = params.get('plan');
      setCurrentPlan(plan);
      setBanner({ tone: 'success', msg: `🎉 You are now on the ${plan} plan!` });
    }
    if (params.get('billing') === 'error') {
      setBanner({ tone: 'critical', msg: 'Billing failed. Please try again.' });
    }
  }, []);

  const handleSelectPlan = async (planKey) => {
    setSelecting(planKey);
    try {
      const res = await API.post('/auth/billing/select', { plan: planKey });
      if (planKey === 'free') {
        setCurrentPlan('free');
        setBanner({ tone: 'success', msg: 'You are on the Free plan.' });
      } else if (res.data.confirmationUrl) {
        // Redirect to Shopify billing confirmation page
        window.top.location.href = res.data.confirmationUrl;
      }
    } catch (err) {
      const detail = err.response?.data?.detail || err.response?.data?.error || err.message;
      setBanner({ tone: 'critical', msg: `Failed to select plan: ${detail}` });
    } finally {
      setSelecting(null);
    }
  };

  if (loading) return <Page><Text>Loading plans...</Text></Page>;

  return (
    <Page title="Choose Your Plan">
      <BlockStack gap="500">

        {banner && (
          <Banner tone={banner.tone} onDismiss={() => setBanner(null)}>
            {banner.msg}
          </Banner>
        )}

        <Text variant="bodyMd" tone="subdued" alignment="center">
          Start free, upgrade when you're ready. All plans include the storefront widget.
        </Text>

        <InlineGrid columns={3} gap="400">
          {Object.entries(plans).map(([key, plan]) => (
            <Card key={key}>
              <BlockStack gap="400">

                {/* Plan header */}
                <BlockStack gap="200">
                  <InlineGrid columns="1fr auto">
                    <Text variant="headingLg" fontWeight="bold">{plan.name}</Text>
                    <Badge tone={PLAN_COLORS[key]?.badge}>
                      {key === currentPlan ? 'Current' : key === 'growth' ? 'Popular' : ''}
                    </Badge>
                  </InlineGrid>

                  <Text variant="heading2xl" fontWeight="bold">
                    {plan.price === 0 ? 'Free' : `$${plan.price}`}
                    {plan.price > 0 && (
                      <Text as="span" variant="bodyMd" tone="subdued"> /month</Text>
                    )}
                  </Text>

                  {plan.trialDays && (
                    <Badge tone="success">{plan.trialDays}-day free trial</Badge>
                  )}
                </BlockStack>

                <Divider />

                {/* Features */}
                <BlockStack gap="200">
                  <Text variant="bodyMd" fontWeight="semibold">What's included:</Text>
                  <List type="bullet">
                    {plan.features?.map((f, i) => (
                      <List.Item key={i}>{f}</List.Item>
                    ))}
                  </List>
                </BlockStack>

                <Divider />

                {/* Bundle limit */}
                <Text variant="bodySm" tone="subdued">
                  {plan.bundleLimit >= 999
                    ? 'Unlimited bundles'
                    : `Up to ${plan.bundleLimit} bundle${plan.bundleLimit > 1 ? 's' : ''}`}
                </Text>

                {/* CTA Button */}
                <Button
                  variant={key === currentPlan ? 'secondary' : 'primary'}
                  fullWidth
                  disabled={key === currentPlan || selecting === key}
                  loading={selecting === key}
                  onClick={() => handleSelectPlan(key)}
                  tone={key === 'growth' ? 'success' : undefined}
                >
                  {key === currentPlan
                    ? 'Current Plan'
                    : key === 'free'
                    ? 'Downgrade to Free'
                    : `Upgrade to ${plan.name}`}
                </Button>

              </BlockStack>
            </Card>
          ))}
        </InlineGrid>

        {/* Footer note */}
        <Text variant="bodySm" tone="subdued" alignment="center">
          Billed monthly through Shopify. Cancel anytime from your Shopify admin.
          Test mode is active during development.
        </Text>

      </BlockStack>
    </Page>
  );
}