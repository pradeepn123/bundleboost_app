import React, { useEffect, useState, useCallback } from 'react';
import { Spinner } from '@shopify/polaris';
import { useNavigate } from 'react-router-dom';
import { getBundles, getAnalytics, getSetupStatus } from '../api/bundles';
import { useCurrency } from '../hooks/useCurrency';
import { getBundleStatus, STATUS } from '../utils/bundleStatus';
import './Dashboard.css';

// ── SVG icons ──────────────────────────────────────────
const IcoEye    = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>;
const IcoCart   = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>;
const IcoBag    = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>;
const IcoDollar = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>;
const IcoCheck  = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>;
const IcoPlus   = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>;
const IcoArrow  = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>;
const IcoEdit   = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>;
const IcoTrend  = ({ up }) => up
  ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#008060" strokeWidth="2.5" strokeLinecap="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
  : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#d82c0d" strokeWidth="2.5" strokeLinecap="round"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg>;
const IcoBook   = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>;
const IcoChat   = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>;
const IcoVideo  = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>;

// ── Bundle type config ─────────────────────────────────
const TYPE_LABELS = { volume: 'Volume', fixed: 'Fixed', bogo: 'BOGO', mix_match: 'Mix & Match' };
const TYPE_COLORS = { volume: '#6366f1', fixed: '#0ea5e9', bogo: '#f59e0b', mix_match: '#10b981' };
const RANK_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6'];

// ── Stat card ──────────────────────────────────────────
function StatCard({ icon, label, value, sub, accent, trend }) {
  return (
    <div className="db-stat-card">
      <div className="db-stat-card__top">
        <div className="db-stat-card__icon" style={{ background: `${accent}15`, color: accent }}>
          {icon}
        </div>
        {trend !== undefined && (
          <div className={`db-stat-card__trend db-stat-card__trend--${trend >= 0 ? 'up' : 'down'}`}>
            <IcoTrend up={trend >= 0} />{Math.abs(trend)}%
          </div>
        )}
      </div>
      <div>
        <div className="db-stat-card__value">{value}</div>
        <div className="db-stat-card__label">{label}</div>
      </div>
      {sub && <div className="db-stat-card__sub">{sub}</div>}
    </div>
  );
}

// ── Checklist step ─────────────────────────────────────
function Step({ done, label, action, actionLabel }) {
  return (
    <div className="db-step">
      <div className={`db-step__circle${done ? ' db-step__circle--done' : ''}`}>
        {done && <IcoCheck />}
      </div>
      <span className={`db-step__label${done ? ' db-step__label--done' : ''}`}>{label}</span>
      {!done && action && (
        <button onClick={action} className="db-step__action">
          {actionLabel} <IcoArrow />
        </button>
      )}
      {done && <span className="db-step__done-badge">Done</span>}
    </div>
  );
}

// ── Mini sparkline (7-day bar chart) ───────────────────
function Sparkline({ data, color }) {
  if (!data || data.length === 0) return null;
  const max = Math.max(...data, 1);
  return (
    <div className="db-spark">
      {data.map((v, i) => (
        <div
          key={i}
          title={v}
          className="db-spark-bar"
          style={{
            background: color,
            height: `${Math.max((v / max) * 100, 4)}%`,
            opacity: 0.75 + (i / data.length) * 0.25,
          }}
        />
      ))}
    </div>
  );
}

// ── Bundle type pill ───────────────────────────────────
function TypePill({ type }) {
  const color = TYPE_COLORS[type] || '#6d7175';
  const label = TYPE_LABELS[type] || type;
  return (
    <span className="db-type-pill" style={{ color, background: `${color}15` }}>
      {label}
    </span>
  );
}

// ── Main Dashboard ─────────────────────────────────────
export default function Dashboard() {
  const navigate  = useNavigate();
  const currency  = useCurrency();
  const [bundles,   setBundles]   = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading,   setLoading]   = useState(true);
  const [period,    setPeriod]    = useState(30);
  const [showAll,   setShowAll]   = useState(false);
  const [setup,     setSetup]     = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      getBundles(),
      getAnalytics(period),
      getSetupStatus().catch(() => null),
    ])
      .then(([bRes, aRes, sRes]) => {
        setBundles(bRes.data.bundles || []);
        setAnalytics(aRes.data.success ? aRes.data.summary : null);
        setSetup(sRes?.data || null);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [period]);

  useEffect(() => { load(); }, [load]);

  const activeBundles = bundles.filter((b) => getBundleStatus(b).key === STATUS.ACTIVE).length;
  // The theme app embed has to be switched on before anything renders on the
  // storefront, and it's the step merchants most often miss — a bundle can look
  // perfectly set up in here while shoppers see nothing.
  const widgetLive     = Boolean(setup?.widgetSeen);
  const themeEditorUrl = setup?.themeEditorUrl;
  const openThemeEditor = () => { if (themeEditorUrl) window.open(themeEditorUrl, '_top'); };
  // Bundles are live but the widget has never once rendered → almost certainly
  // the app embed is still off. Worth shouting about.
  const widgetMissing = bundles.some((b) => getBundleStatus(b).key === STATUS.ACTIVE) && setup && !widgetLive;

  const stepsTotal    = 5;
  const stepsDone     = [
    true,
    bundles.length > 0,
    bundles.some((b) => getBundleStatus(b).key === STATUS.ACTIVE),
    widgetLive,
    (analytics?.purchases || 0) > 0,
  ].filter(Boolean).length;

  const spark7 = (() => {
    if (!analytics?.dailyStats) return [];
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      const day = analytics.dailyStats.filter((s) => s._id.date === d && s._id.event === 'add_to_cart');
      days.push(day.reduce((s, x) => s + x.count, 0));
    }
    return days;
  })();

  const displayBundles = showAll ? bundles : bundles.slice(0, 5);

  if (loading) {
    return (
      <div className="db-loading">
        <Spinner size="large" />
      </div>
    );
  }

  return (
    <div className="db-page">

      {/* ── Header ── */}
      <div className="db-header">
        <div className="db-header__deco db-header__deco--1" />
        <div className="db-header__deco db-header__deco--2" />

        <div className="db-header__inner">
          <div>
            <div className="db-header__brand">
              <div className="db-header__logo">🚀</div>
              <span className="db-header__app-name">BundleBoost</span>
            </div>
            <h1 className="db-header__title">Welcome back 👋</h1>
            <p className="db-header__subtitle">
              {activeBundles > 0
                ? `You have ${activeBundles} active bundle${activeBundles > 1 ? 's' : ''} running on your store.`
                : 'Create your first bundle to start boosting sales.'}
            </p>
          </div>
          <button onClick={() => navigate('/bundles/new')} className="db-header__cta">
            <IcoPlus /> Create bundle
          </button>
        </div>
      </div>

      {/* ── Widget-not-live warning ──
          Active bundles but the storefront widget has never reported a view:
          the theme app embed is almost certainly still switched off, so
          shoppers are seeing nothing at all. */}
      {widgetMissing && (
        <div className="db-alert">
          <div className="db-alert__icon">⚠️</div>
          <div className="db-alert__body">
            <div className="db-alert__title">Your bundles aren't showing on your storefront yet</div>
            <p className="db-alert__text">
              BundleBoost needs to be switched on in your theme before shoppers can see your
              bundles. Open the theme editor, enable <strong>BundleBoost Widget</strong> under
              App embeds, and hit Save.
            </p>
          </div>
          <button onClick={openThemeEditor} className="db-alert__btn" disabled={!themeEditorUrl}>
            Open theme editor <IcoArrow />
          </button>
        </div>
      )}

      <div className="db-body">

        {/* ── Stats row ── */}
        <div className="db-stats">
          <StatCard icon={<IcoEye />}    label="Bundle views" value={(analytics?.views || 0).toLocaleString()}    accent="#6366f1" sub={`Last ${period} days`} />
          <StatCard icon={<IcoCart />}   label="Add to cart"  value={(analytics?.cartAdds || 0).toLocaleString()}  accent="#0ea5e9" sub={`Conversion: ${analytics?.conversionRate || 0}%`} />
          <StatCard icon={<IcoBag />}    label="Purchases"    value={(analytics?.purchases || 0).toLocaleString()} accent="#f59e0b" sub="Bundle orders" />
          <StatCard icon={<IcoDollar />} label="Revenue"      value={`${currency}${(analytics?.revenue || 0).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} accent="#10b981" sub={`Saved: ${currency}${(analytics?.discountSaved || 0).toFixed(2)}`} />
        </div>

        {/* ── Two-column layout ── */}
        <div className="db-grid">

          {/* ════ LEFT COLUMN ════ */}
          <div className="db-col-left">

            {/* Recent bundles */}
            <div className="db-card">
              <div className="db-card__header">
                <div>
                  <div className="db-card__title-lg">Recent bundles</div>
                  <div className="db-card__subtitle">{bundles.length} total · {activeBundles} active</div>
                </div>
                <div className="db-card__header-actions">
                  <select
                    value={period}
                    onChange={(e) => setPeriod(Number(e.target.value))}
                    className="db-period-select"
                  >
                    <option value={7}>Last 7 days</option>
                    <option value={30}>Last 30 days</option>
                    <option value={90}>Last 90 days</option>
                  </select>
                  <button onClick={() => navigate('/bundles')} className="db-btn-outline">
                    View all <IcoArrow />
                  </button>
                </div>
              </div>

              {/* Table header */}
              {bundles.length > 0 && (
                <div className="db-tbl-head">
                  {['Bundle', 'Type', 'Products', 'Status', ''].map((h) => (
                    <div key={h} className="db-tbl-head__cell">{h}</div>
                  ))}
                </div>
              )}

              {bundles.length === 0 ? (
                <div className="db-empty">
                  <div className="db-empty__icon">📦</div>
                  <div className="db-empty__title">No bundles yet</div>
                  <div className="db-empty__text">Create your first bundle to start increasing average order value.</div>
                  <button onClick={() => navigate('/bundles/new')} className="db-btn-primary">
                    <IcoPlus /> Create your first bundle
                  </button>
                </div>
              ) : (
                <>
                  {displayBundles.map((b) => {
                    const discount = b.discountTiers?.[0];
                    const discStr  = discount
                      ? discount.discountType === 'percentage'
                        ? `${discount.discountValue}% off`
                        : `${currency}${discount.discountValue} off`
                      : '—';
                    return (
                      <div key={b._id} className="db-tbl-row">
                        {/* Name + images */}
                        <div className="db-bundle-meta">
                          <div className="db-bundle-imgs">
                            {b.products?.slice(0, 2).map((p, pi) => (
                              <div key={pi} className={`db-bundle-img${pi > 0 ? ' db-bundle-img--stacked' : ''}`}>
                                {p.image
                                  ? <img src={p.image} alt="" />
                                  : <span className="db-bundle-img__emoji">📦</span>}
                              </div>
                            ))}
                            {(!b.products || b.products.length === 0) && (
                              <div className="db-bundle-img">
                                <span className="db-bundle-img__emoji">📦</span>
                              </div>
                            )}
                          </div>
                          <div className="db-bundle-info">
                            <div className="db-bundle-name">{b.name}</div>
                            <div className="db-bundle-disc">{discStr}</div>
                          </div>
                        </div>

                        {/* Type */}
                        <div><TypePill type={b.bundleType} /></div>

                        {/* Products count */}
                        <div className="db-bundle-count">{b.products?.length || 0}</div>

                        {/* Status */}
                        <div>
                          <span className={`db-status db-status--${getBundleStatus(b).key}`}>
                            {getBundleStatus(b).key === STATUS.ACTIVE ? '● ' : '○ '}
                            {getBundleStatus(b).label}
                          </span>
                        </div>

                        {/* Edit */}
                        <div>
                          <button onClick={() => navigate(`/bundles/${b._id}/edit`)} className="db-btn-edit">
                            <IcoEdit /> Edit
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {bundles.length > 5 && (
                    <div className="db-show-more">
                      <button onClick={() => setShowAll(!showAll)} className="db-btn-link">
                        {showAll ? 'Show less' : `Show all ${bundles.length} bundles`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Performance summary */}
            <div className="db-card--padded">
              <div className="db-card__title-sm">Performance summary</div>
              {[
                { label: 'Conversion rate',   value: `${analytics?.conversionRate || 0}%`,                                                                                                color: '#6366f1' },
                { label: 'Avg discount saved', value: analytics?.purchases > 0 ? `${currency}${((analytics?.discountSaved || 0) / analytics.purchases).toFixed(2)}` : '—', color: '#10b981' },
                { label: 'Revenue per view',  value: analytics?.views > 0 ? `${currency}${((analytics?.revenue || 0) / analytics.views).toFixed(2)}` : '—',               color: '#f59e0b' },
              ].map(({ label, value, color }) => (
                <div key={label} className="db-perf-row">
                  <span className="db-perf-label">{label}</span>
                  <span className="db-perf-value" style={{ color }}>{value}</span>
                </div>
              ))}
            </div>

            {/* Get support */}
            <div className="db-card--padded">
              <div className="db-card__title-sm" style={{ marginBottom: 10 }}>Get support</div>
              {[
                { icon: <IcoBook />,  label: 'Documentation',  sub: 'Setup guides & FAQs' },
                { icon: <IcoChat />,  label: 'Live chat',       sub: 'Talk to our team' },
                { icon: <IcoVideo />, label: 'Video tutorials', sub: 'Watch & learn' },
              ].map(({ icon, label, sub }) => (
                <div key={label} className="db-support-item">
                  <span className="db-support-icon">{icon}</span>
                  <div className="db-support-info">
                    <div className="db-support-label">{label}</div>
                    <div className="db-support-sub">{sub}</div>
                  </div>
                  <span className="db-support-arrow"><IcoArrow /></span>
                </div>
              ))}
            </div>

            {/* 7-day activity chart */}
            {spark7.some((v) => v > 0) && (
              <div className="db-card--padded">
                <div className="db-spark-header">
                  <div>
                    <div className="db-card__title">7-day cart activity</div>
                    <div className="db-card__subtitle">Add-to-cart events from bundle widget</div>
                  </div>
                  <span className="db-spark-period">Last 7 days</span>
                </div>
                <Sparkline data={spark7} color="#6366f1" />
                <div className="db-spark-labels">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                    <span key={d} className="db-spark-label">{d}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Top performing bundles */}
            {analytics?.topBundles?.length > 0 && (
              <div className="db-card">
                <div className="db-card__header-sm">
                  <div className="db-card__title">Top performing bundles</div>
                  <div className="db-card__subtitle">Ranked by revenue generated</div>
                </div>
                {analytics.topBundles.map((b, i) => (
                  <div key={i} className="db-top-row">
                    <div
                      className="db-top-rank"
                      style={{ background: `${RANK_COLORS[i]}20`, color: RANK_COLORS[i] }}
                    >
                      #{i + 1}
                    </div>
                    <div className="db-top-meta">
                      <div className="db-top-name">{b._id || 'Unknown bundle'}</div>
                      <div className="db-top-orders">{b.sales} orders</div>
                    </div>
                    <div className="db-top-revenue">{currency}{(b.revenue || 0).toFixed(2)}</div>
                  </div>
                ))}
              </div>
            )}

          </div>

          {/* ════ RIGHT SIDEBAR ════ */}
          <div className="db-col-right">

            {/* Getting started */}
            <div className="db-card">
              <div className="db-gs-header">
                <div className="db-gs-title-row">
                  <span className="db-gs-title">Getting started</span>
                  <span className="db-gs-count">{stepsDone}/{stepsTotal} done</span>
                </div>
                <div className="db-gs-bar-wrap">
                  <div className="db-gs-bar-fill" style={{ width: `${(stepsDone / stepsTotal) * 100}%` }} />
                </div>
              </div>
              <div className="db-gs-steps">
                <Step done label="Install BundleBoost" />
                <Step done={bundles.length > 0}              label="Create your first bundle"  actionLabel="Create"        action={() => navigate('/bundles/new')} />
                <Step done={bundles.some((b) => getBundleStatus(b).key === STATUS.ACTIVE)} label="Activate a bundle"          actionLabel="Manage"        action={() => navigate('/bundles')} />
                <Step done={widgetLive}                     label="Turn on the widget in your theme" actionLabel="Open theme editor" action={openThemeEditor} />
                <Step done={(analytics?.purchases || 0) > 0} label="Make your first bundle sale" actionLabel="View analytics" action={() => navigate('/analytics')} />
              </div>
            </div>

            {/* Pro tip */}
            <div className="db-tip">
              <div className="db-tip__header">
                <span className="db-tip__star">★</span>
                <span className="db-tip__title">Pro tip</span>
              </div>
              <p className="db-tip__text">
                Bundles with 3+ tiers and custom labels convert <strong>2-3× better</strong> than plain discounts. Add a "Best Value" tag to your top tier.
              </p>
              <button onClick={() => navigate('/bundles/new')} className="db-tip__btn">
                Create optimized bundle →
              </button>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
