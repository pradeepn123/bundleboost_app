import React, { useEffect, useState } from 'react';
import { Spinner, Icon } from '@shopify/polaris';
import { ViewIcon, EditIcon, DeleteIcon } from '@shopify/polaris-icons';
import { useNavigate } from 'react-router-dom';
import { getBundles, deleteBundle } from '../api/bundles';
import { useCurrency } from '../hooks/useCurrency';
import { getBundleStatus, STATUS } from '../utils/bundleStatus';

// Status pill colours. Scheduled/Expired exist because a bundle's real state is
// its Active/Draft toggle combined with its scheduled window — not the toggle alone.
const STATUS_PILL = {
  [STATUS.ACTIVE]:    { backgroundColor: '#dcfce7', color: '#166534' },
  [STATUS.SCHEDULED]: { backgroundColor: '#fef3c7', color: '#92400e' },
  [STATUS.EXPIRED]:   { backgroundColor: '#fee2e2', color: '#991b1b' },
  [STATUS.DRAFT]:     { backgroundColor: '#f3f4f6', color: '#6b7280' },
};


const APP_URL = 'https://fool-speculate-pumice.ngrok-free.dev';

function CopyBtn({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); });
  };
  return (
    <button onClick={copy} style={{ flexShrink: 0, background: copied ? '#059669' : '#fff', color: copied ? '#fff' : '#374151', border: '1px solid #d1d5db', borderRadius: 6, padding: '6px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s' }}>
      {copied ? '✓ Copied!' : label}
    </button>
  );
}

function WidgetBanner() {
  const [tab, setTab]             = useState('theme-ext');
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('bb_widget_dismissed') === '1');

  const manualSnippet = `<script src="${APP_URL}/widget/bundle-widget.js" data-shop="{{ shop.permanent_domain }}" data-product-id="{{ product.id }}" defer></script>`;
  const deployCmd     = `cd /Users/pradeepkumarneginhal/Desktop/bundleboost && shopify app deploy`;

  const dismiss = () => { localStorage.setItem('bb_widget_dismissed', '1'); setDismissed(true); };

  if (dismissed) return null;

  const tabStyle = (active) => ({
    padding: '6px 14px', fontSize: 12, fontWeight: active ? 700 : 500,
    border: 'none', borderRadius: 6, cursor: 'pointer',
    background: active ? '#0f172a' : 'transparent',
    color: active ? '#fff' : '#64748b',
    transition: 'all 0.15s',
  });

  return (
    <div style={{ background: '#fff', border: '1.5px solid #f59e0b', borderRadius: 12, marginBottom: 22, overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
      {/* Header */}
      <div style={{ background: 'linear-gradient(135deg, #78350f, #92400e)', padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 20 }}>🎁</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14, color: '#fff' }}>Widget not active on your storefront</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 }}>
              Bundles are ready — complete one setup step to show them on product pages.
            </div>
          </div>
        </div>
        <button onClick={dismiss} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.6)', fontSize: 20, cursor: 'pointer', lineHeight: 1 }}>×</button>
      </div>

      {/* Tabs */}
      <div style={{ padding: '10px 20px 0', borderBottom: '1px solid #f1f5f9', display: 'flex', gap: 4, background: '#fafafa' }}>
        <button onClick={() => setTab('theme-ext')} style={tabStyle(tab === 'theme-ext')}>⭐ Theme App Extension (Recommended)</button>
        <button onClick={() => setTab('manual')} style={tabStyle(tab === 'manual')}>Manual (Quick)</button>
      </div>

      <div style={{ padding: '18px 20px' }}>
        {tab === 'theme-ext' && (
          <div>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#374151', lineHeight: 1.6 }}>
              Deploy the extension once, then enable it per-theme with a toggle — no code editing needed. The widget loads automatically on every product page.
            </p>

            {/* Step 1 */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '14px 16px', marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: '#0f172a', marginBottom: 8 }}>
                Step 1 — Deploy extension <span style={{ background: '#dbeafe', color: '#1e40af', fontSize: 11, padding: '2px 8px', borderRadius: 20, marginLeft: 6 }}>Run once in terminal</span>
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>Run this command in your project terminal (you'll be prompted to log in with Shopify):</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <code style={{ flex: 1, background: '#0f172a', color: '#e2e8f0', borderRadius: 8, padding: '10px 14px', fontSize: 12, display: 'block', fontFamily: 'monospace' }}>
                  shopify app deploy
                </code>
                <CopyBtn text={deployCmd} label="Copy" />
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>Run from: <code style={{ background: '#f1f5f9', padding: '1px 6px', borderRadius: 4 }}>/Users/pradeepkumarneginhal/Desktop/bundleboost</code></div>
            </div>

            {/* Step 2 */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '14px 16px', marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: '#0f172a', marginBottom: 8 }}>
                Step 2 — Enable in Theme Customizer <span style={{ background: '#dcfce7', color: '#166534', fontSize: 11, padding: '2px 8px', borderRadius: 20, marginLeft: 6 }}>In Shopify Admin</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[
                  '1. Shopify Admin → Online Store → Themes',
                  '2. Click Customize on your active theme',
                  '3. Click the App Embeds tab (eye icon in left sidebar)',
                  '4. Find "BundleBoost Bundle Widget" → toggle ON',
                  '5. Click Save',
                ].map((step, i) => (
                  <div key={i} style={{ fontSize: 13, color: '#374151', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                    <span style={{ color: '#10b981', fontWeight: 700, flexShrink: 0 }}>✓</span>
                    <span>{step}</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '10px 14px', fontSize: 12, color: '#1e40af' }}>
              💡 After enabling, the widget loads automatically on every product page — no code changes needed for future updates.
            </div>
          </div>
        )}

        {tab === 'manual' && (
          <div>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#374151', lineHeight: 1.6 }}>
              Add one line to your theme code. Works immediately, no CLI needed. Best for testing.
            </p>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '14px 16px', marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: '#0f172a', marginBottom: 8 }}>How to install manually</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                {[
                  'Shopify Admin → Online Store → Themes',
                  'Click ⋯ → Edit code on your active theme',
                  'Open theme.liquid (under Layout)',
                  'Find </body> near the bottom of the file',
                  'Paste the snippet below just before </body>',
                  'Click Save',
                ].map((step, i) => (
                  <div key={i} style={{ fontSize: 13, color: '#374151', display: 'flex', gap: 8 }}>
                    <span style={{ background: '#0f172a', color: '#fff', borderRadius: '50%', width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, flexShrink: 0 }}>{i + 1}</span>
                    <span>{step}</span>
                  </div>
                ))}
              </div>

              <div style={{ fontWeight: 600, fontSize: 12, color: '#374151', marginBottom: 6 }}>Paste this snippet:</div>
              <div style={{ background: '#0f172a', borderRadius: 8, padding: '12px 14px', marginBottom: 8 }}>
                <code style={{ color: '#86efac', fontSize: 11, fontFamily: 'monospace', wordBreak: 'break-all', display: 'block', lineHeight: 1.6 }}>
                  {manualSnippet}
                </code>
              </div>
              <CopyBtn text={manualSnippet} label="Copy snippet" />
            </div>

            <div style={{ background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 8, padding: '10px 14px', fontSize: 12, color: '#92400e' }}>
              ⚠️ If the ngrok URL changes, you'll need to update this snippet. Use Theme App Extension for a permanent solution.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const TYPE_LABELS = {
  fixed:     'Fixed bundle',
  mix_match: 'Mix & Match',
  volume:    'Volume discount',
  bogo:      'BOGO',
};

function getDiscount(bundle, currency) {
  const tier = bundle.discountTiers?.[0];
  if (!tier) return '—';
  return tier.discountType === 'percentage'
    ? `${tier.discountValue}% Off`
    : `${currency}${tier.discountValue} Off`;
}

function ActionBtn({ icon, label, onClick, danger }) {
  const [hovered, setHovered] = useState(false);
  return (
    <button
      title={label}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        width: 36, height: 36,
        borderRadius: 10,
        border: '1px solid #e8e8e8',
        backgroundColor: hovered ? (danger ? '#fff0f0' : '#f4f4f4') : '#fff',
        cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        transition: 'background 0.15s',
        boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
      }}
    >
      <Icon source={icon} tone={danger ? 'critical' : 'base'} />
    </button>
  );
}

const FILTERS = ['all', 'active', 'inactive'];

export default function BundleList() {
  const navigate = useNavigate();
  const currency = useCurrency();
  const [bundles, setBundles]         = useState([]);
  const [loading, setLoading]         = useState(true);
  const [filter, setFilter]           = useState('all');
  const [bannerShown, setBannerShown] = useState(true);

  const fetchBundles = () => {
    setLoading(true);
    getBundles()
      .then((r) => setBundles(r.data.bundles || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchBundles(); }, []);

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this bundle? This cannot be undone.')) return;
    await deleteBundle(id);
    fetchBundles();
  };

  const counts = {
    all:      bundles.length,
    active:   bundles.filter((b) => getBundleStatus(b).key === STATUS.ACTIVE).length,
    inactive: bundles.filter((b) => getBundleStatus(b).key !== STATUS.ACTIVE).length,
  };

  const filtered = bundles.filter((b) => {
    if (filter === 'active')   return getBundleStatus(b).key === STATUS.ACTIVE;
    if (filter === 'inactive') return getBundleStatus(b).key !== STATUS.ACTIVE;
    return true;
  });

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '6rem' }}>
        <Spinner size="large" />
      </div>
    );
  }

  return (
    <div style={{ padding: '24px 28px', maxWidth: 1100, margin: '0 auto' }}>

      {/* ── Widget banner ───────────────────────────────────────────────────── */}
      <WidgetBanner />

      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: '#1a1a1a' }}>Bundles</h1>
        <button
          onClick={() => navigate('/bundles/new')}
          style={{
            backgroundColor: '#1a1a1a', color: '#fff',
            border: 'none', borderRadius: 8,
            padding: '10px 20px', fontSize: 14, fontWeight: 600,
            cursor: 'pointer', letterSpacing: '0.2px',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#333')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#1a1a1a')}
        >
          + Create new bundle
        </button>
      </div>

      {/* ── Upgrade banner ──────────────────────────────────────────────────── */}
      {bannerShown && (
        <div style={{
          backgroundColor: '#EFF6FF',
          border: '1px solid #BFDBFE',
          borderRadius: 10,
          padding: '16px 20px',
          marginBottom: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12,
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span style={{ fontSize: 16 }}>💡</span>
              <span style={{ fontWeight: 700, fontSize: 15, color: '#1e3a5f' }}>
                Unlock more with a paid plan
              </span>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: '#4b6cb7', lineHeight: 1.5 }}>
              Free plan allows 1 bundle. Upgrade to Starter for 10 bundles or Growth for unlimited.
            </p>
            <button
              onClick={() => navigate('/pricing')}
              style={{
                border: '1.5px solid #1e3a5f', borderRadius: 6,
                padding: '6px 14px',
                backgroundColor: '#fff', color: '#1e3a5f',
                cursor: 'pointer', fontSize: 13, fontWeight: 600,
              }}
            >
              View plans
            </button>
          </div>
          <button
            onClick={() => setBannerShown(false)}
            style={{
              background: 'none', border: 'none',
              cursor: 'pointer', fontSize: 20, color: '#93c5fd',
              lineHeight: 1, flexShrink: 0,
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* ── Main card ───────────────────────────────────────────────────────── */}
      <div style={{
        backgroundColor: '#fff',
        borderRadius: 12,
        border: '1px solid #e8e8e8',
        overflow: 'hidden',
        boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
      }}>

        {/* Filter tabs */}
        <div style={{
          padding: '14px 20px',
          borderBottom: '1px solid #f0f0f0',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}>
          {FILTERS.map((tab) => {
            const active = filter === tab;
            return (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                style={{
                  padding: '5px 14px',
                  borderRadius: 20,
                  border: active ? 'none' : '1px solid #e0e0e0',
                  backgroundColor: active ? '#1a1a1a' : 'transparent',
                  color: active ? '#fff' : '#6b7280',
                  fontSize: 13,
                  fontWeight: active ? 600 : 400,
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                  transition: 'all 0.15s',
                }}
              >
                {tab === 'all' ? 'All' : tab.charAt(0).toUpperCase() + tab.slice(1)}
                <span style={{
                  marginLeft: 6,
                  fontSize: 11,
                  fontWeight: 500,
                  opacity: 0.7,
                }}>
                  {counts[tab]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Empty state */}
        {filtered.length === 0 ? (
          <div style={{ padding: '60px 24px', textAlign: 'center' }}>
            <div style={{ fontSize: 44, marginBottom: 12 }}>📦</div>
            <p style={{ fontSize: 16, fontWeight: 600, color: '#1a1a1a', margin: '0 0 6px' }}>
              No bundles here
            </p>
            <p style={{ fontSize: 14, color: '#9ca3af', margin: '0 0 20px' }}>
              {filter === 'all'
                ? 'Create your first bundle to boost average order value.'
                : `No ${filter} bundles found.`}
            </p>
            {filter === 'all' && (
              <button
                onClick={() => navigate('/bundles/new')}
                style={{
                  backgroundColor: '#008060', color: '#fff',
                  border: 'none', borderRadius: 8,
                  padding: '10px 22px', fontSize: 14, fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Create bundle
              </button>
            )}
          </div>
        ) : (
          /* Table */
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ backgroundColor: '#fafafa' }}>
                {['Name', 'Discount', 'Status', 'Type', ''].map((h, i) => (
                  <th key={i} style={{
                    padding: '11px 16px',
                    textAlign: i === 4 ? 'right' : 'left',
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#9ca3af',
                    textTransform: 'uppercase',
                    letterSpacing: '0.6px',
                    borderBottom: '1px solid #f0f0f0',
                  }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((bundle) => (
                <tr
                  key={bundle._id}
                  style={{ borderTop: '1px solid #f7f7f7', transition: 'background 0.1s' }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fafafa')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '')}
                >
                  {/* Name */}
                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: '#1a1a1a' }}>
                      {bundle.name}
                    </div>
                    <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2 }}>
                      {bundle.products?.length || 0} product{bundle.products?.length !== 1 ? 's' : ''}
                      {' · '}
                      {bundle.discountTiers?.length || 0} tier{bundle.discountTiers?.length !== 1 ? 's' : ''}
                    </div>
                  </td>

                  {/* Discount */}
                  <td style={{ padding: '14px 16px', fontSize: 14, fontWeight: 500, color: '#1a1a1a' }}>
                    {getDiscount(bundle, currency)}
                  </td>

                  {/* Status */}
                  <td style={{ padding: '14px 16px' }}>
                    <span style={{
                      display: 'inline-block',
                      padding: '3px 11px',
                      borderRadius: 20,
                      fontSize: 12,
                      fontWeight: 600,
                      ...STATUS_PILL[getBundleStatus(bundle).key],
                    }}>
                      {getBundleStatus(bundle).label}
                    </span>
                  </td>

                  {/* Type */}
                  <td style={{ padding: '14px 16px', fontSize: 13, color: '#6b7280' }}>
                    {TYPE_LABELS[bundle.bundleType] || bundle.bundleType}
                  </td>

                  {/* Actions */}
                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <ActionBtn icon={ViewIcon}   label="View"   onClick={() => navigate(`/bundles/${bundle._id}/edit`)} />
                      <ActionBtn icon={EditIcon}   label="Edit"   onClick={() => navigate(`/bundles/${bundle._id}/edit`)} />
                      <ActionBtn icon={DeleteIcon} label="Delete" onClick={() => handleDelete(bundle._id)} danger />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Footer */}
        {filtered.length > 0 && (
          <div style={{
            padding: '12px 20px',
            borderTop: '1px solid #f0f0f0',
            textAlign: 'center',
            fontSize: 13,
            color: '#9ca3af',
          }}>
            Showing {filtered.length} of {bundles.length} bundle{bundles.length !== 1 ? 's' : ''}
          </div>
        )}
      </div>
    </div>
  );
}
