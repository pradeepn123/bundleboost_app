import { useState, useEffect, useCallback } from 'react';
import { Spinner } from '@shopify/polaris';
import { getAnalytics } from '../api/bundles';
import './Analytics.css';

// ── Helpers ───────────────────────────────────────────────────────────────────

function pct(curr, prev) {
  if (!prev || prev === 0) return curr > 0 ? 100 : 0;
  return (((curr - prev) / prev) * 100).toFixed(1);
}

function fmtMoney(v) {
  return '$' + Number(v || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fmtNum(v) {
  return Number(v || 0).toLocaleString();
}

// ── SVG Line Chart ─────────────────────────────────────────────────────────────

function LineChart({ data = [], prevData = [], color = '#2c6ecb', yPrefix = '' }) {
  const W = 600, H = 160;
  const PAD = { top: 16, right: 16, bottom: 28, left: yPrefix === '$' ? 56 : 44 };
  const cW = W - PAD.left - PAD.right;
  const cH = H - PAD.top - PAD.bottom;

  const allVals = [...data.map(d => d.value), ...prevData.map(d => d.value)];
  const maxVal = Math.max(...allVals, 0.01);

  const toPoints = (pts) =>
    pts.map((p, idx) => {
      const x = PAD.left + (pts.length > 1 ? (idx / (pts.length - 1)) : 0.5) * cW;
      const y = PAD.top + cH - (p.value / maxVal) * cH;
      return [x, y];
    });

  const pts     = toPoints(data);
  const prevPts = toPoints(prevData);

  const polyStr = (coords) => coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

  const areaPath = (coords) => {
    if (coords.length < 2) return '';
    const top  = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L ');
    const botR = `${coords[coords.length - 1][0].toFixed(1)},${(PAD.top + cH).toFixed(1)}`;
    const botL = `${coords[0][0].toFixed(1)},${(PAD.top + cH).toFixed(1)}`;
    return `M ${botL} L ${top} L ${botR} Z`;
  };

  // y-axis labels: 0, mid, max
  const yTicks = [0, maxVal / 2, maxVal].map((v, i) => ({
    v, y: PAD.top + cH - (v / maxVal) * cH,
    label: yPrefix === '$' ? fmtMoney(v) : fmtNum(Math.round(v)),
  }));

  // x-axis: first / mid / last date labels
  const xTicks = (() => {
    if (!data.length) return [];
    const ticks = [{ label: data[0].date.slice(5), x: PAD.left }];
    if (data.length > 3) ticks.push({ label: data[Math.floor(data.length / 2)].date.slice(5), x: PAD.left + cW / 2 });
    if (data.length > 1) ticks.push({ label: data[data.length - 1].date.slice(5), x: PAD.left + cW });
    return ticks;
  })();

  const gradId = `g${color.replace('#', '')}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" preserveAspectRatio="none" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* grid lines + y labels */}
      {yTicks.map((t, i) => (
        <g key={i}>
          <line x1={PAD.left} y1={t.y} x2={PAD.left + cW} y2={t.y}
            stroke="#e1e3e5" strokeWidth="1" />
          <text x={PAD.left - 6} y={t.y + 4} textAnchor="end"
            fill="#8c9196" fontSize="10" fontFamily="system-ui">{t.label}</text>
        </g>
      ))}

      {/* x labels */}
      {xTicks.map((t, i) => (
        <text key={i} x={t.x} y={H - 6} textAnchor="middle"
          fill="#8c9196" fontSize="10" fontFamily="system-ui">{t.label}</text>
      ))}

      {/* previous period dashed */}
      {prevPts.length > 1 && (
        <polyline points={polyStr(prevPts)} fill="none"
          stroke={color} strokeWidth="1.5" strokeDasharray="5,4" strokeOpacity="0.45" />
      )}

      {/* current area + line */}
      {pts.length > 1 ? (
        <>
          <path d={areaPath(pts)} fill={`url(#${gradId})`} />
          <polyline points={polyStr(pts)} fill="none"
            stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </>
      ) : (
        <line x1={PAD.left} y1={PAD.top + cH} x2={PAD.left + cW} y2={PAD.top + cH}
          stroke={color} strokeWidth="2" />
      )}
    </svg>
  );
}

// ── KPI Card ──────────────────────────────────────────────────────────────────

function KpiCard({ title, value, prevValue, prefix = '', suffix = '', hint }) {
  const change   = Number(pct(value, prevValue));
  const isUp     = change >= 0;
  const display  = prefix === '$' ? fmtMoney(value) : `${prefix}${fmtNum(value)}${suffix}`;

  return (
    <div className="an-kpi">
      <div className="an-kpi__title">{title}</div>
      <div className="an-kpi__value">{display}</div>
      <div className={`an-kpi__change ${isUp ? 'an-kpi__change--up' : 'an-kpi__change--dn'}`}>
        <span className="an-kpi__arrow">{isUp ? '↗' : '↘'}</span>
        {Math.abs(change)}%
      </div>
      {hint && <div className="an-kpi__hint">{hint}</div>}
    </div>
  );
}

// ── Chart Card ────────────────────────────────────────────────────────────────

function ChartCard({ title, desc, data, prevData, color, yPrefix, legendA, legendB }) {
  return (
    <div className="an-chart-card">
      <div className="an-chart-card__hd">
        <div>
          <div className="an-chart-card__title">{title}</div>
          <div className="an-chart-card__desc">{desc}</div>
        </div>
        <div className="an-chart-legend">
          <span className="an-chart-legend__dot" style={{ background: color }} />
          <span>{legendA}</span>
          <span className="an-chart-legend__dot an-chart-legend__dot--dash" style={{ borderColor: color }} />
          <span>{legendB}</span>
        </div>
      </div>
      <LineChart data={data} prevData={prevData} color={color} yPrefix={yPrefix} />
    </div>
  );
}

// ── Main Analytics Page ───────────────────────────────────────────────────────

const RANGE_OPTS = [
  { label: 'Last 7 days',  value: '7'  },
  { label: 'Last 30 days', value: '30' },
  { label: 'Last 90 days', value: '90' },
];

export default function Analytics() {
  const [days,    setDays]    = useState('30');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback((d) => {
    setLoading(true);
    getAnalytics(d)
      .then(res => setSummary(res.data.summary))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(days); }, [days, load]);

  const s = summary || {};

  return (
    <div className="an-page">

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="an-header">
        <h1 className="an-header__title">Analytics</h1>
        <div className="an-header__actions">
          <div className="an-seg">
            {RANGE_OPTS.map(o => (
              <button key={o.value}
                className={`an-seg__btn${days === o.value ? ' an-seg__btn--active' : ''}`}
                onClick={() => setDays(o.value)}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="an-loading">
          <Spinner size="large" />
        </div>
      ) : (
        <>
          {/* ── KPI row ─────────────────────────────────────────────────── */}
          <div className="an-kpi-row">
            <KpiCard title="Bundle Revenue"   value={s.revenue || 0}        prevValue={s.prevRevenue || 0}    prefix="$"  hint="From completed purchases" />
            <KpiCard title="Purchases"        value={s.purchases || 0}      prevValue={s.prevPurchases || 0}              hint="Orders with a bundle" />
            <KpiCard title="Widget Views"     value={s.views || 0}          prevValue={s.prevViews || 0}                  hint="Product page impressions" />
            <KpiCard title="Conversion Rate"  value={s.conversionRate || 0} prevValue={s.prevConversionRate || 0} suffix="%" hint="Views → add to cart" />
          </div>

          {/* ── Charts row ──────────────────────────────────────────────── */}
          <div className="an-charts-row">
            <ChartCard
              title="Daily Revenue"
              desc="Revenue generated by bundle purchases each day"
              data={s.dailyRevenueSeries || []}
              color="#2c6ecb"
              yPrefix="$"
              legendA="Current period"
              legendB="Previous period"
            />
            <ChartCard
              title="Daily Widget Views"
              desc="How many times your bundle widget was seen each day"
              data={s.dailyViewsSeries || []}
              color="#008060"
              yPrefix=""
              legendA="Current period"
              legendB="Previous period"
            />
          </div>

          {/* ── Top Bundles ──────────────────────────────────────────────── */}
          <div className="an-card">
            <div className="an-card__hd">
              <span className="an-card__title">Top Performing Bundles</span>
              <span className="an-card__sub">By revenue in selected period</span>
            </div>
            {s.topBundles?.length > 0 ? (
              <table className="an-table">
                <thead>
                  <tr>
                    <th>Bundle name</th>
                    <th className="an-table__r">Sales</th>
                    <th className="an-table__r">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {s.topBundles.map((b, i) => (
                    <tr key={i}>
                      <td>
                        <div className="an-table__name">
                          <span className="an-table__rank">#{i + 1}</span>
                          {b._id || 'Unnamed bundle'}
                        </div>
                      </td>
                      <td className="an-table__r">{fmtNum(b.sales)}</td>
                      <td className="an-table__r">{fmtMoney(b.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="an-empty">
                <div className="an-empty__icon">📦</div>
                <div className="an-empty__text">No purchase data yet</div>
                <div className="an-empty__sub">Revenue data will appear here once customers start buying bundles.</div>
              </div>
            )}
          </div>

          {/* ── Recent Activity ─────────────────────────────────────────── */}
          <div className="an-card">
            <div className="an-card__hd">
              <span className="an-card__title">Most Recent Activity</span>
              <span className="an-card__sub">Last 7 days</span>
            </div>
            {s.dailyStats?.length > 0 ? (
              <table className="an-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Event</th>
                    <th className="an-table__r">Count</th>
                    <th className="an-table__r">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {s.dailyStats.map((d, i) => (
                    <tr key={i}>
                      <td>{d._id?.date}</td>
                      <td>
                        <span className={`an-badge an-badge--${d._id?.event === 'purchase' ? 'green' : 'blue'}`}>
                          {d._id?.event === 'purchase' ? 'Purchase' : 'Add to cart'}
                        </span>
                      </td>
                      <td className="an-table__r">{fmtNum(d.count)}</td>
                      <td className="an-table__r">{fmtMoney(d.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="an-empty">
                <div className="an-empty__icon">📊</div>
                <div className="an-empty__text">No recent activity</div>
                <div className="an-empty__sub">Cart adds and purchases will be tracked here automatically.</div>
              </div>
            )}
          </div>

        </>
      )}
    </div>
  );
}
