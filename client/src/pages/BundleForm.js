import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Spinner, Button, Select } from '@shopify/polaris';
import { useNavigate, useParams } from 'react-router-dom';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import { createBundle, getBundle, getBundles, updateBundle, deleteBundle, searchProducts, getAbTest, startAbTest, stopAbTest, getCustomization, getSetupStatus } from '../api/bundles';
import { useCurrency } from '../hooks/useCurrency';
import { getBundleStatus, formatWhen } from '../utils/bundleStatus';
import {
  IconHelpCircle, IconBack, IconChevron, IconSearch,
  IconPlus, IconClose, IconTrash, IconInfo, IconSelect, IconBox,
  IconSparkle, IconDrag, IconEdit, IconDesktop, IconMobile,
} from './BundleIcons';
import { BUNDLE_TYPES } from './BundleIllustrations';
import './BundleForm.css';

// ── Constants ──────────────────────────────────────────────────────────────────
// A fresh Volume Discounts bundle starts with three options: a "buy 1" baseline
// (no discount, quantity locked) plus two discount tiers.
const DEFAULT_VOLUME_TIERS = [
  { quantity: 1, discountType: 'none',       discountValue: 0,  tierTitle: 'Buy {quantity}', tierLabel: 'Standard', tierTag: '', badge: '', selectedByDefault: true,  allowExtra: false },
  { quantity: 2, discountType: 'percentage', discountValue: 10, tierTitle: 'Buy {quantity}', tierLabel: '',         tierTag: '', badge: '', selectedByDefault: false, allowExtra: false },
  { quantity: 3, discountType: 'percentage', discountValue: 15, tierTitle: 'Buy {quantity}', tierLabel: '',         tierTag: '', badge: '', selectedByDefault: false, allowExtra: false },
];

// Turns the shop's saved widget appearance settings into CSS custom properties
// for the live preview, so it shows the same colours the storefront renders.
// Mirrors applyCustomization() in extensions/bundleboost-widget/assets/bundle-widget.js.
function customizationVars(c) {
  if (!c) return undefined;
  return {
    '--bbp-bg':            c.bgType === 'colored' ? (c.bgColor || '#fff') : '#fff',
    '--bbp-border-color':  c.borderColor || '#e1e3e5',
    '--bbp-border-width':  `${Math.min(4, Math.max(0, Math.round(c.borderWidth ?? 1)))}px`,
    '--bbp-radius':        `${c.borderRadius ?? 10}px`,
    '--bbp-text':          c.textColor || '#202223',
    '--bbp-btn-bg':        c.buttonBgColor || '#202223',
    '--bbp-btn-color':     c.buttonTextColor || '#fff',
    '--bbp-variant-bg':    c.variantBgColor || '#fff',
    '--bbp-variant-border': c.variantBorderColor || '#e1e3e5',
    '--bbp-badge-bg':      c.badgeEnabled ? (c.badgeBgColor || '#dc2626') : '#dc2626',
    '--bbp-badge-color':   c.badgeEnabled ? (c.badgeTextColor || '#fff') : '#fff',
    ...(c.fontFamily ? { '--bbp-font': c.fontFamily } : {}),
    '--bbp-font-size':     `${c.fontSize || 14}px`,
  };
}

// Builds a stored ISO timestamp from the admin's date + time inputs.
//
// Returns null for an empty date, and null (never a throw) for a malformed one:
// `new Date('nonsense').toISOString()` raises a RangeError, which used to escape
// as an opaque "Failed to save bundle" with no hint that a date was at fault.
//
// `endOfDay` matters for the end field. A blank end time used to fall back to
// 00:00, so choosing "ends 10 Nov" killed the bundle at the *start* of the 10th
// and it was never live that day. An end date with no time now means the end of
// that day, which is what "runs until the 10th" plainly means.
function buildTimestamp(date, time, { endOfDay = false } = {}) {
  if (!date) return null;
  const d = new Date(`${date}T${time || (endOfDay ? '23:59' : '00:00')}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// 'choose' / 'required' were the original names for the reward-selection rule.
// Normalising on read means old bundles keep working without a data migration:
//   choose   → one reward, picked by the shopper   → single
//   required → every reward is added               → multiple
function normaliseSelRule(rule) {
  if (rule === 'single' || rule === 'choose') return 'single';
  return 'multiple';
}

// Active-date fields are entered in the admin's own timezone — shown in the
// labels so there's no ambiguity about what "start time" means.
const localTimeZone = (() => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time'; }
  catch (_) { return 'local time'; }
})();

// Splits a stored ISO datetime back into local <input type="date"/"time"> string values.
function splitDateTime(iso) {
  if (!iso) return ['', ''];
  const d = new Date(iso);
  if (isNaN(d.getTime())) return ['', ''];
  const pad = n => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return [date, time];
}


// ── SelectWrap ─────────────────────────────────────────────────────────────────
function SelectWrap({ value, onChange, children, sm }) {
  return (
    <div className={`bf-select-wrap${sm ? ' bf-select-wrap--sm' : ''}`}>
      <select value={value} onChange={onChange}>{children}</select>
      <span className="bf-select-icon"><IconSelect /></span>
    </div>
  );
}

// ── RichText ───────────────────────────────────────────────────────────────────
// Same Quill editor Shopify's classic product-description field is built on.
// The array form lets Quill build the toolbar (and fill in its own icons) —
// grouped/ordered to match Shopify's own product description editor:
// B/I/U/S, inline code, super/subscript, lists, outdent, 4 separate align buttons.
const RT_MODULES = {
  toolbar: [
    ['bold', 'italic', 'underline', 'strike'],
    ['code'],
    [{ script: 'super' }, { script: 'sub' }],
    [{ list: 'bullet' }, { list: 'ordered' }],
    [{ indent: '-1' }],
    [{ align: '' }, { align: 'center' }, { align: 'right' }, { align: 'justify' }],
  ],
  history: { delay: 500, maxStack: 100, userOnly: true },
};
const RT_FORMATS = ['bold', 'italic', 'underline', 'strike', 'code', 'script', 'list', 'indent', 'align'];

// Quill ships no built-in "Undo"/"Redo" toolbar control — these are its own
// icon markup (same style as every other toolbar button) for the pair we
// append after Quill builds its toolbar.
const RT_UNDO_SVG = '<svg viewBox="0 0 18 18"><polygon class="ql-fill ql-stroke" points="6 10 4 12 2 10 6 10"></polygon><path class="ql-stroke" d="M8.09,13.91A4.6,4.6,0,0,0,9,14,5,5,0,1,0,4,9"></path></svg>';
const RT_REDO_SVG = '<svg viewBox="0 0 18 18"><polygon class="ql-fill ql-stroke" points="12 10 14 12 16 10 12 10"></polygon><path class="ql-stroke" d="M9.91,13.91A4.6,4.6,0,0,1,9,14,5,5,0,1,1,14,9"></path></svg>';

function RichText({ value, onChange, placeholder }) {
  const wrapRef = useRef(null);
  const quillRef = useRef(null);

  // Append a right-aligned Undo/Redo group to Quill's own toolbar and wire
  // the clicks straight to the editor's history module.
  useEffect(() => {
    const editor = quillRef.current?.getEditor?.();
    const toolbarEl = wrapRef.current?.querySelector('.ql-toolbar');
    if (!editor || !toolbarEl || toolbarEl.querySelector('.ql-undo')) return;

    const group = document.createElement('span');
    group.className = 'ql-formats bf-rt-toolbar__end';

    const makeBtn = (cls, title, svg, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = cls;
      btn.title = title;
      btn.innerHTML = svg;
      btn.addEventListener('click', onClick);
      return btn;
    };

    group.appendChild(makeBtn('ql-undo', 'Undo', RT_UNDO_SVG, () => editor.history.undo()));
    group.appendChild(makeBtn('ql-redo', 'Redo', RT_REDO_SVG, () => editor.history.redo()));
    toolbarEl.appendChild(group);
  }, []);

  // Quill emits "<p><br></p>" for an empty doc — normalise that to "" so an
  // untouched description doesn't get saved as junk markup.
  const handleChange = (html) => {
    onChange(html === '<p><br></p>' ? '' : html);
  };

  return (
    <div className="bf-rt" ref={wrapRef}>
      <ReactQuill
        ref={quillRef}
        theme="snow"
        value={value || ''}
        onChange={handleChange}
        modules={RT_MODULES}
        formats={RT_FORMATS}
        placeholder={placeholder}
      />
    </div>
  );
}

// ── ProductThumb ───────────────────────────────────────────────────────────────
function ProductThumb({ image, size = 'md' }) {
  return (
    <div className={`bf-product-thumb${size === 'sm' ? ' bf-product-thumb--sm' : ''}`}>
      {image
        ? <img src={image} alt="" />
        : <span className={`bf-thumb-emoji${size === 'sm' ? ' bf-thumb-emoji--sm' : ''}`}>📦</span>}
    </div>
  );
}

// ── ReAuthLink ─────────────────────────────────────────────────────────────────
function ReAuthLink() {
  const shop = localStorage.getItem('bb_shop') || new URLSearchParams(window.location.search).get('shop') || '';
  const [status, setStatus] = useState('idle');
  const [debug, setDebug]   = useState(null);

  const checkStatus = async () => {
    setStatus('checking');
    setDebug(null);
    try {
      const res  = await fetch(`/api/shop/debug?shop=${shop}`);
      const data = await res.json();
      setDebug(data);
    } catch (e) {
      setDebug({ error: e.message });
    } finally {
      setStatus('idle');
    }
  };

  const doReInstall = async () => {
    setStatus('deactivating');
    try { await fetch(`/api/shop/deactivate?shop=${shop}`, { method: 'POST' }); } catch (_) {}
    const rootUrl = `${window.location.origin}/?shop=${shop}`;
    try { window.top.location.href = rootUrl; return; } catch (_) {}
    try { window.parent.location.href = rootUrl; return; } catch (_) {}
    window.location.href = rootUrl;
  };

  return (
    <div className="reauth">
      <div className="reauth__btns">
        <button
          onClick={doReInstall}
          disabled={status === 'deactivating'}
          className="bf-btn bf-btn--danger"
        >
          {status === 'deactivating' ? 'Redirecting…' : 'Re-install app →'}
        </button>
        <button
          onClick={checkStatus}
          disabled={status === 'checking'}
          className="bf-btn bf-btn--secondary bf-btn--sm-text"
        >
          {status === 'checking' ? 'Checking…' : 'Check status'}
        </button>
      </div>

      {debug && (
        <div className="reauth__debug">
          {debug.error ? (
            <span className="reauth__fail">Error: {debug.error}</span>
          ) : (
            <>
              <div className="reauth__debug-row">
                <strong>Products API:</strong>{' '}
                {debug.productsApiOk
                  ? <span className="reauth__ok">✓ Working — token has read_products</span>
                  : <span className="reauth__fail">✗ Failed ({debug.productsStatus}) — {JSON.stringify(debug.productsError)}</span>}
              </div>
              <div className="reauth__debug-row">
                <strong>Has read_products scope:</strong>{' '}
                {debug.hasReadProducts
                  ? <span className="reauth__ok">✓ Yes</span>
                  : <span className="reauth__fail">✗ No — click "Re-install app" above</span>}
              </div>
              <div className="reauth__scopes">
                <strong>Stored scopes:</strong> {debug.storedScope || '(none)'}
              </div>
            </>
          )}
        </div>
      )}

      <div className="reauth__note">
        <strong>Note:</strong> Shopify development stores auto-approve installs without a permission
        screen — that's normal. Click <strong>Check status</strong> first to see if your token
        already has <code>read_products</code>. If not, click <strong>Re-install app</strong>.
      </div>
    </div>
  );
}

// ── Accordion ──────────────────────────────────────────────────────────────────
function Accordion({ title, children, defaultOpen = false, badge }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="accordion">
      <button className="accordion__trigger" onClick={() => setOpen(!open)}>
        <span className="accordion__title">
          {title}
          {badge && <span className="accordion__badge">{badge}</span>}
        </span>
        <IconChevron up={open} />
      </button>
      {open && <div className="accordion__body">{children}</div>}
    </div>
  );
}

// ── AdvPanel ───────────────────────────────────────────────────────────────────
// A collapsible sub-panel used inside the "Advanced settings" accordion.
function AdvPanel({ title, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="adv-panel">
      <button type="button" className="adv-panel__hd" onClick={() => setOpen(o => !o)}>
        <span className="adv-panel__title">{title}</span>
        <span className="adv-panel__chev"><IconChevron up={open} /></span>
      </button>
      {open && <div className="adv-panel__body">{children}</div>}
    </div>
  );
}

// ── TypeCard ───────────────────────────────────────────────────────────────────
function TypeCard({ type, onSelect }) {
  const disabled = Boolean(type.comingSoon);
  return (
    <div
      className={`type-card${disabled ? ' type-card--disabled' : ''}`}
      onClick={!disabled ? onSelect : undefined}
    >
      <div className="type-card__illo">
        <type.Illustration />
      </div>
      <div className="type-card__footer">
        <div className="type-card__meta">
          <span className="type-card__name">
            {type.name}
            {type.aiIcon && <span className="type-card__ai"> ✦</span>}
          </span>
          {type.badge && <span className="type-card__badge">{type.badge}</span>}
          <button
            className="type-card__help"
            title={type.desc}
            onClick={e => e.stopPropagation()}
          >
            <IconHelpCircle />
          </button>
        </div>
        <button
          className="type-card__sel"
          onClick={!disabled ? onSelect : undefined}
          disabled={disabled}
        >
          {disabled ? 'Coming soon' : 'Select'}
        </button>
      </div>
    </div>
  );
}

// ── ProductPicker modal ────────────────────────────────────────────────────────
function ProductPicker({ selectedIds, onAdd, onClose }) {
  const [query,    setQuery]    = useState('');
  const [results,  setResults]  = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [apiError, setApiError] = useState(null);
  const timer    = useRef(null);
  const didMount = useRef(false);

  const doSearch = useCallback(async (q) => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await searchProducts(q);
      setResults(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      const status  = err.response?.status;
      const errCode = err.response?.data?.error;
      if (status === 403 || errCode === 'REAUTH_REQUIRED') {
        setApiError('REAUTH');
      } else {
        setApiError(err.response?.data?.message || err.response?.data?.error || 'Could not load products.');
      }
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { doSearch(''); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!didMount.current) { didMount.current = true; return; }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => doSearch(query), 400);
    return () => clearTimeout(timer.current);
  }, [query, doSearch]);

  return (
    <div className="picker-overlay" onClick={onClose}>
      <div className="picker-modal" onClick={e => e.stopPropagation()}>
        <div className="picker-header">
          <span className="picker-header__title">Select products</span>
          <button className="bf-btn--icon" onClick={onClose}><IconClose /></button>
        </div>

        <div className="picker-search">
          <div className="picker-search__wrap">
            <span className="picker-search__icon"><IconSearch /></span>
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search products…"
              className="bf-input picker-search__input"
            />
          </div>
        </div>

        <div className="picker-results">
          {loading && (
            <div className="picker-loading">
              <div className="picker-spinner" />
              <div className="picker-loading__txt">Loading products…</div>
            </div>
          )}

          {!loading && apiError === 'REAUTH' && (
            <div className="picker-reauth">
              <div className="picker-reauth__hd">
                <div className="picker-reauth__icon">🔒</div>
                <div>
                  <div className="picker-reauth__title">Permission required</div>
                  <div className="picker-reauth__desc">
                    Your app's access token was installed before <strong>read_products</strong> permission was added.
                    You need to re-authorize the app once to grant this permission.
                  </div>
                </div>
              </div>
              <div className="picker-reauth__steps">
                <div className="picker-reauth__steps-title">Steps to fix:</div>
                <ol>
                  <li>Click <strong>"Re-authorize app"</strong> below</li>
                  <li>Shopify will show an approval screen — click <strong>Install</strong></li>
                  <li>You'll be redirected back to BundleBoost automatically</li>
                  <li>Come back here and click <strong>"Select products"</strong> again</li>
                </ol>
              </div>
              <ReAuthLink />
            </div>
          )}

          {!loading && apiError && apiError !== 'REAUTH' && (
            <div className="picker-generic-err">{apiError}</div>
          )}

          {!loading && !apiError && results.length === 0 && (
            <div className="picker-empty">
              {query ? `No products found for "${query}"` : 'No products found in your store.'}
            </div>
          )}

          {results.map(p => {
            const pid   = String(p.id);
            const isSel = selectedIds.includes(pid);
            const price = p.variants?.[0]?.price;
            return (
              <div
                key={pid}
                className={`picker-row${isSel ? ' picker-row--added' : ' picker-row--ptr'}`}
                onClick={() => !isSel && onAdd(p)}
              >
                <div className="picker-row__thumb">
                  {p.image?.src
                    ? <img src={p.image.src} alt="" />
                    : <span className="bf-thumb-emoji">📦</span>}
                </div>
                <div className="picker-row__info">
                  <div className="picker-row__title">{p.title}</div>
                  {price && <div className="picker-row__price">${parseFloat(price).toFixed(2)}</div>}
                </div>
                {isSel
                  ? <span className="picker-row__added-lbl">Added ✓</span>
                  : <button className="picker-row__add-btn">Add</button>}
              </div>
            );
          })}
        </div>

        <div className="picker-footer">
          <button className="bf-btn bf-btn--secondary" onClick={onClose}>Cancel</button>
          <button className="bf-btn bf-btn--primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

// ── TierRow ────────────────────────────────────────────────────────────────────
function TierRow({ tier, index, currency, canRemove, isLast, defaultOpen, onChange, onRemove }) {
  const [open, setOpen] = useState(defaultOpen);
  const noDiscount = tier.discountType === 'none';
  const qtyLocked  = index === 0; // the "buy 1" baseline option keeps quantity fixed

  return (
    <div className="opt-card">
      <div className="opt-card__hd" onClick={() => setOpen(o => !o)}>
        <div className="opt-card__hd-l">
          <span className={`opt-card__chev${open ? ' opt-card__chev--open' : ''}`}><IconChevron up={open} /></span>
          <span className="opt-card__label">OPTION {index + 1}</span>
        </div>
        {canRemove && (
          <button className="opt-card__del" title="Remove option"
            onClick={e => { e.stopPropagation(); onRemove(); }}>
            <IconTrash />
          </button>
        )}
      </div>

      {open && (
        <div className="opt-card__body">
          <div className="opt-card__row1">
            <div className="opt-card__field">
              <label className="bf-label--sm">Quantity</label>
              <input
                type="number" value={tier.quantity} min={1}
                disabled={qtyLocked}
                onChange={e => onChange('quantity', e.target.value)}
                className="bf-input bf-input--sm"
              />
            </div>
            <div className="opt-card__field opt-card__field--grow">
              <label className="bf-label--sm">Discount type</label>
              <SelectWrap sm value={tier.discountType} onChange={e => onChange('discountType', e.target.value)}>
                <option value="none">No discount</option>
                <option value="percentage">Percentage discount</option>
                <option value="fixed">Fixed amount off</option>
              </SelectWrap>
            </div>
            <div className="opt-card__field">
              <label className="bf-label--sm">Value</label>
              <div className="bf-input-sfx">
                <input
                  type="number" value={noDiscount ? 0 : tier.discountValue} min={0}
                  disabled={noDiscount}
                  onChange={e => onChange('discountValue', e.target.value)}
                  className="bf-input bf-input--sm"
                />
                <span className="bf-input-sfx__text">
                  {tier.discountType === 'fixed' ? currency : '%'}
                </span>
              </div>
            </div>
          </div>

          <div className="opt-card__row2">
            <div className="opt-card__field opt-card__field--grow">
              <label className="bf-label--sm">Title</label>
              <input
                value={tier.tierTitle || ''} placeholder="Buy {quantity}"
                onChange={e => onChange('tierTitle', e.target.value)}
                className="bf-input bf-input--sm"
              />
            </div>
            <div className="opt-card__field opt-card__field--grow">
              <label className="bf-label--sm">Label</label>
              <input
                value={tier.tierLabel || ''}
                placeholder={noDiscount ? 'Standard' : 'Save (discount)'}
                onChange={e => onChange('tierLabel', e.target.value)}
                className="bf-input bf-input--sm"
              />
            </div>
            <div className="opt-card__field opt-card__field--grow">
              <label className="bf-label--sm">Badge</label>
              <input
                value={tier.badge || ''}
                placeholder="e.g. Most popular"
                onChange={e => onChange('badge', e.target.value)}
                className="bf-input bf-input--sm"
              />
            </div>
          </div>

          <label className="opt-card__chk-row">
            <input
              type="checkbox" checked={!!tier.selectedByDefault}
              onChange={e => onChange('selectedByDefault', e.target.checked)}
              className="bf-checkbox"
            />
            <span className="opt-card__chk-lbl">Selected by default</span>
            <span className="opt-card__chk-info" title="Customers see this option pre-selected on the product page.">
              <IconInfo />
            </span>
          </label>
          {isLast && (
            <label className="opt-card__chk-row">
              <input
                type="checkbox" checked={!!tier.allowExtra}
                onChange={e => onChange('allowExtra', e.target.checked)}
                className="bf-checkbox"
              />
              <span className="opt-card__chk-lbl">Allow extra items</span>
            </label>
          )}
        </div>
      )}
    </div>
  );
}

// ── BundlePreview ──────────────────────────────────────────────────────────────
function BundlePreview({
  tiers, currency, products, name,
  discountLabel = 'BUNDLE', showPricePerItem = false, hideCompareAtPrice = false,
  variantsAllowed = false, variantSelector = 'dropdown',
}) {
  const defaultSel = tiers.findIndex(t => t.selectedByDefault);
  const [selIdx, setSelIdx] = useState(defaultSel >= 0 ? defaultSel : 1 < tiers.length ? 1 : 0);
  useEffect(() => {
    const d = tiers.findIndex(t => t.selectedByDefault);
    setSelIdx(d >= 0 ? d : Math.min(1, tiers.length - 1));
  }, [tiers.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!tiers.length) return null;

  const prod      = products[0];
  const unitPrice = parseFloat(prod?.price || 10);

  const calcNet = t => {
    if (t.discountType === 'none' || !t.discountValue) return unitPrice * t.quantity;
    if (t.discountType === 'percentage') return unitPrice * t.quantity * (1 - t.discountValue / 100);
    return Math.max(0, unitPrice * t.quantity - t.discountValue);
  };

  const selTier = tiers[selIdx];

  return (
    <div className="vol-prev">
      {/* Product hero */}
      <div className="vol-prev__hero">
        {prod?.image
          ? <img src={prod.image} alt="" className="vol-prev__hero-img" />
          : <div className="vol-prev__hero-empty">📦</div>}
      </div>

      {/* Product bar */}
      <div className="vol-prev__bar">
        <span className="vol-prev__bar-name">{prod?.title || 'Your Product'}</span>
        <span className="vol-prev__bar-price">{currency}{unitPrice.toFixed(2)}</span>
      </div>

      {/* Variant picker (illustrative — real options are fetched live on the storefront) */}
      {variantsAllowed && (
        variantSelector === 'swatches' ? (
          <div className="vol-prev__swatches">
            {['#111827', '#dc2626', '#2563eb'].map((c, i) => (
              <span key={c} className={`vol-prev__swatch${i === 0 ? ' vol-prev__swatch--sel' : ''}`} style={{ background: c }} />
            ))}
          </div>
        ) : (
          <select className="vol-prev__variant-select" disabled>
            <option>Select variant</option>
          </select>
        )
      )}

      {/* Widget */}
      <div className="vol-prev__widget">
        <div className="vol-prev__widget-title-row">
          <div className="vol-prev__widget-title">{name || 'Buy more, Save more'}</div>
          {discountLabel && <span className="vol-prev__label-badge">{discountLabel}</span>}
        </div>

        {(() => {
          // Auto "Most popular" badge: the recommended middle tier (2nd option)
          // when there are 3+ tiers, otherwise the last tier.
          const autoBadgeIdx = tiers.length >= 3 ? 1 : tiers.length - 1;
          return tiers.map((t, i) => {
            const net    = calcNet(t);
            const gross  = unitPrice * t.quantity;
            const isSel  = i === selIdx;
            const hasBadge = t.badge || (tiers.length > 1 && i === autoBadgeIdx ? 'Most popular' : '');
            const label  = t.tierLabel || (t.discountType === 'none' ? 'Standard' : t.discountType === 'percentage' ? `Save ${t.discountValue}%` : `Save ${currency}${t.discountValue}`);
            const tName  = (t.tierTitle || (t.allowExtra ? `Buy ${t.quantity}+` : `Buy ${t.quantity}`))
              .replace(/\{quantity\}/g, t.allowExtra ? `${t.quantity}+` : t.quantity);
            return (
              <div
                key={i}
                className={`vol-prev__opt${isSel ? ' vol-prev__opt--sel' : ''}${hasBadge ? ' vol-prev__opt--badged' : ''}`}
                onClick={() => setSelIdx(i)}
              >
                {hasBadge && <div className="vol-prev__badge">{hasBadge}</div>}
                <div className="vol-prev__opt-inner">
                  <div className="vol-prev__opt-l">
                    <div className={`vol-prev__radio${isSel ? ' vol-prev__radio--on' : ''}`}>
                      {isSel && <div className="vol-prev__radio-dot" />}
                    </div>
                    <span className="vol-prev__opt-name">{tName}</span>
                    {label && <span className="vol-prev__opt-label">{label}</span>}
                  </div>
                  <div className="vol-prev__opt-r">
                    <span className="vol-prev__price">{currency}{net.toFixed(2)}</span>
                    {net < gross && !hideCompareAtPrice && <span className="vol-prev__orig">{currency}{gross.toFixed(2)}</span>}
                  </div>
                </div>
                {showPricePerItem && (
                  <div className="vol-prev__per-item">{currency}{(net / t.quantity).toFixed(2)} each</div>
                )}
              </div>
            );
          });
        })()}

        <button className="vol-prev__cta">
          Add {selTier.allowExtra ? `${selTier.quantity}+` : selTier.quantity} to Cart
        </button>
      </div>
    </div>
  );
}



// ── BogoLivePreview ────────────────────────────────────────────────────────────
function BogoLivePreview({ bogoTemplate, triggerProducts, rewardProducts, currency }) {
  const trigger      = triggerProducts[0];
  const triggerPrice = trigger?.price ? `${currency}${Number(trigger.price).toFixed(2)}` : null;
  const triggerTitle = trigger?.title || 'Your product';

  const PhoneShell = ({ children }) => (
    <div className="blp">
      <div className="blp__screen">
        <div className={`blp__hero${trigger?.image ? '' : ' blp__hero--empty'}`}>
          {trigger?.image ? <img src={trigger.image} alt="" /> : '📦'}
        </div>
        <div className="blp__bar">
          <span className="blp__bar-title">{triggerTitle}</span>
          {triggerPrice && <span className="blp__bar-price">{triggerPrice}</span>}
        </div>
        <div className="blp__content">{children}</div>
      </div>
    </div>
  );

  if (bogoTemplate === 'addons') {
    const rewards = rewardProducts.length
      ? rewardProducts
      : [{ title: 'Addon product 1', price: 0 }, { title: 'Addon product 2', price: 0 }];
    return (
      <PhoneShell>
        <div className="blp__sect-title">Buy One, Get Addons</div>
        {rewards.slice(0, 3).map((r, i) => (
          <div key={i} className={`blp-addon ${i === 0 ? 'blp-addon--on' : 'blp-addon--off'}`}>
            <div className="blp-addon__row">
              <div className={`blp-addon__chk ${i === 0 ? 'blp-addon__chk--on' : 'blp-addon__chk--off'}`}>
                {i === 0 && '✓'}
              </div>
              {r.image
                ? <img src={r.image} alt="" className="blp-addon__thumb" />
                : <div className="blp-addon__thumb blp-addon__thumb--empty">📦</div>}
              <div className="blp__addon-info">
                <div className="blp-addon__title">{r.title}</div>
                <div className="blp-addon__price">
                  {r.price > 0 ? `+ ${currency}${Number(r.price).toFixed(2)}` : '+ Free'}
                </div>
              </div>
            </div>
          </div>
        ))}
        <div className="blp__cta">Add to cart</div>
      </PhoneShell>
    );
  }

  // Gift template
  const gift      = rewardProducts[0];
  const giftTitle = gift?.title || 'Free gift';
  const giftPrice = gift?.price ? `${currency}${Number(gift.price).toFixed(2)}` : null;
  return (
    <PhoneShell>
      <div className="blp__sect-title">Buy more, Get Free Gift</div>
      <div className="blp-gift-opt blp-gift-opt--plain">
        <div className="blp-gift-radio blp-gift-radio--off" />
        <span className="blp__buy-label">Buy 1{triggerPrice ? ` — ${triggerPrice}` : ''}</span>
      </div>
      <div className="blp-gift-opt blp-gift-opt--active">
        <div className="blp-gift-opt__row">
          <div className="blp-gift-radio blp-gift-radio--on">
            <div className="blp-gift-radio__dot" />
          </div>
          <span className="blp__gift-label">Buy 2, Get gift free</span>
        </div>
        {gift ? (
          <div className="blp-gift-card">
            {gift.image
              ? <img src={gift.image} alt="" className="blp-gift-card__thumb" />
              : <div className="blp-gift-card__thumb blp-gift-card__thumb--empty">📦</div>}
            <span className="blp-gift-card__name">{giftTitle}</span>
            <div className="blp__gift-actions">
              <div className="blp-gift-card__free">Free</div>
              {giftPrice && <div className="blp-gift-card__orig">{giftPrice}</div>}
            </div>
          </div>
        ) : (
          <div className="blp-gift-placeholder">Select reward product →</div>
        )}
      </div>
      <div className="blp__cta">Add to cart</div>
    </PhoneShell>
  );
}


// ── Mix & match: Sections ──────────────────────────────────────────────────────
// Each section is a group of products the shopper chooses from, plus how many
// they must take from it. "Buy 2 tops + 1 pair of jeans" is two sections.
// Rows stay collapsed until edited, so a bundle with several groups is still
// scannable at a glance.
function SectionsCard({ sections, onAdd, onUpdate, onRemove, onOpenPicker, onRemoveProduct }) {
  const [editing, setEditing] = useState(null);

  // Open the first group once a saved bundle finishes loading. Groups are
  // collapsed by default, which made a reopened bundle look like its products
  // had vanished — they were simply hidden behind the summary row.
  const seeded = useRef(false);
  useEffect(() => {
    if (!seeded.current && sections.length > 0) {
      seeded.current = true;
      setEditing(0);
    }
  }, [sections.length]);

  return (
    <div className="bf-card">
      <div className="bf-card__body">
        <div className="bf-card__title">Product groups</div>
        <p className="bf-help bf-help--mb12">
          Build the bundle from groups of products. Shoppers pick their own items from each one.
        </p>

        {sections.map((sec, i) => {
          const open = editing === i;
          const thumb = sec.products[0];
          return (
            <div key={i} className={`mm-section${open ? ' mm-section--open' : ''}`}>
              <div className="mm-section__row">
                <span className="mm-section__grip"><IconDrag /></span>
                <div className="mm-section__thumb">
                  {thumb?.image
                    ? <img src={thumb.image} alt="" />
                    : <span className="bf-thumb-emoji bf-thumb-emoji--sm">📦</span>}
                </div>
                <div className="mm-section__meta">
                  <div className="mm-section__title">{sec.name || `Group ${i + 1}`}</div>
                  <div className="mm-section__sub">
                    Shopper picks {sec.quantity}
                    {sec.products.length ? ` of ${sec.products.length} products` : ' · add products'}
                  </div>
                  {/* Show what's inside without expanding — a collapsed group used
                      to look empty when reopening a saved bundle, which read as
                      though the products had been lost. */}
                  {!open && sec.products.length > 0 && (
                    <div className="mm-section__peek">
                      {sec.products.slice(0, 5).map(p => (
                        <span key={p.productId} className="mm-section__peek-img" title={p.title}>
                          {p.image
                            ? <img src={p.image} alt="" />
                            : <span className="bf-thumb-emoji bf-thumb-emoji--xs">📦</span>}
                        </span>
                      ))}
                      {sec.products.length > 5 && (
                        <span className="mm-section__peek-more">+{sec.products.length - 5}</span>
                      )}
                    </div>
                  )}
                </div>
                <button
                  type="button" className="bf-btn--icon"
                  onClick={() => setEditing(open ? null : i)}
                  title={open ? 'Done' : 'Edit group'}
                >
                  <IconEdit />
                </button>
                <button
                  type="button" className="bf-btn--icon bf-btn--icon-danger"
                  onClick={() => { onRemove(i); setEditing(null); }}
                  title="Remove group"
                >
                  <IconTrash />
                </button>
              </div>

              {open && (
                <div className="mm-section__body">
                  <div className="mm-section__fields">
                    <div className="mm-section__field">
                      <label className="bf-label--sm">Group name</label>
                      <input
                        value={sec.name}
                        onChange={e => onUpdate(i, 'name', e.target.value)}
                        placeholder={`Group ${i + 1}`}
                        className="bf-input bf-input--sm"
                      />
                    </div>
                    <div className="mm-section__field mm-section__field--qty">
                      <label className="bf-label--sm">Items to pick</label>
                      <input
                        type="number" min={1} value={sec.quantity}
                        onChange={e => onUpdate(i, 'quantity', Math.max(1, Number(e.target.value) || 1))}
                        className="bf-input bf-input--sm"
                      />
                    </div>
                  </div>

                  {sec.products.length > 0 && (
                    <div className="mm-section__prods">
                      {sec.products.map(p => (
                        <div key={p.productId} className="bf-product-row bf-product-row--sm bogo-prod">
                          <ProductThumb image={p.image} size="sm" />
                          <div className="bf-product-info">
                            <div className="bf-product-title">{p.title}</div>
                            {p.price > 0 && <div className="bf-product-price">${p.price?.toFixed(2)}</div>}
                          </div>
                          <button className="bf-btn--icon" onClick={() => onRemoveProduct(i, p.productId)}>
                            <IconClose />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <button className="bf-btn bf-btn--secondary bf-btn--full mm-section__add" onClick={() => onOpenPicker(i)}>
                    <IconPlus /> {sec.products.length ? 'Add more products' : 'Select products'}
                  </button>
                </div>
              )}
            </div>
          );
        })}

        <button className="bf-btn bf-btn--dark bf-btn--full" onClick={() => { onAdd(); setEditing(sections.length); }}>
          <IconPlus /> Add product group
        </button>

        {sections.length > 0 && (
          <div className="mm-rules">
            <div className="mm-rules__title">What shoppers must choose</div>
            {sections.map((sec, i) => (
              <div key={i} className="mm-rules__row">
                <span className="mm-rules__name">{sec.name || `Group ${i + 1}`}</span>
                <span className="mm-rules__detail">
                  {sec.quantity} item{sec.quantity > 1 ? 's' : ''} from this group
                </span>
                <button type="button" className="bf-btn bf-btn--secondary bf-btn--sm-text" onClick={() => setEditing(i)}>
                  Edit
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Mix & match live preview ───────────────────────────────────────────────────
// Mirrors what the shopper sees: the bundle title with its struck/discounted
// price, one row per section showing how many items are still needed, and a
// running total that stays honest when nothing has been picked yet.
function MixMatchPreview({ sections, discountMode, discType, discValue, tiers, currency, name }) {
  if (!sections.length) {
    return (
      <div className="sidebar-preview__empty">
        <div className="sidebar-preview__empty-icon"><IconBox /></div>
        <p className="sidebar-preview__empty-txt">Add a product group to see how the bundle will look</p>
      </div>
    );
  }

  // Price the bundle off one of everything the sections require.
  const picked = sections.flatMap(sec => sec.products.slice(0, sec.quantity));
  const gross = picked.reduce((sum, p) => sum + parseFloat(p.price || 0), 0);
  const t = discountMode === 'tiered'
    ? (tiers[0] || {})
    : { discountType: discType, discountValue: discValue };
  const disc = (t.discountType === 'none' || !t.discountValue) ? 0
    : t.discountType === 'percentage' ? gross * t.discountValue / 100
    : Math.min(t.discountValue, gross);
  const net = gross - disc;
  const money = n => `${currency}${n.toFixed(2)}`;

  return (
    <div className="mm-prev">
      <div className="mm-prev__hd">
        <div className="mm-prev__title">{name || 'Mix & match'}</div>
        <div className="mm-prev__prices">
          {disc > 0 && <span className="mm-prev__was">{money(gross)}</span>}
          <span className="mm-prev__now">{money(net)}</span>
        </div>
      </div>

      {sections.map((sec, i) => {
        const needed = sec.quantity;
        const thumb = sec.products[0];
        return (
          <div key={i} className="mm-prev__row">
            <span className="mm-prev__chev"><IconChevron /></span>
            <div className="mm-prev__thumb">
              {thumb?.image
                ? <img src={thumb.image} alt="" />
                : <span className="bf-thumb-emoji bf-thumb-emoji--sm">📦</span>}
            </div>
            <div className="mm-prev__row-info">
              <div className="mm-prev__row-name">{sec.name || `Group ${i + 1}`}</div>
              <div className="mm-prev__row-sub">
                {sec.products.length
                  ? `Pick ${needed} item${needed > 1 ? 's' : ''}`
                  : 'No products added'}
              </div>
            </div>
          </div>
        );
      })}

      <div className="mm-prev__ft">
        <span className="mm-prev__ft-total">{money(0)}</span>
        <span className="mm-prev__ft-note">Nothing picked yet</span>
      </div>
    </div>
  );
}

// ── BOGO form sections ─────────────────────────────────────────────────────────
function BogoBuySection({ triggerType, onTriggerTypeChange, products, onOpenPicker, onRemove, buyQty, onBuyQtyChange }) {
  const isAll = triggerType === 'all';
  return (
    <div className="bogo-sec">
      <div className={`bogo-sec__hd${products.length ? ' bogo-sec__hd--sep' : ''}`}>
        <div className="bogo-sec__title">Customer buys (X)</div>
        <div className="bogo-sec__sub">The offer is triggered for…</div>
        <div className="bogo-radios">
          {[
            { v: 'all',      l: 'All products' },
            { v: 'group',    l: 'Group of products' },
            { v: 'specific', l: 'Specific product' },
          ].map(opt => (
            <label key={opt.v} className="bogo-radio-lbl">
              <input
                type="radio" name="bogo_trigger" value={opt.v}
                checked={triggerType === opt.v}
                onChange={() => onTriggerTypeChange(opt.v)}
              />
              {opt.l}
            </label>
          ))}
        </div>

        <div className="bogo-qty">
          <label className="bf-label--sm">Minimum quantity to trigger</label>
          <input
            type="number" min={1} value={buyQty}
            onChange={e => onBuyQtyChange(Math.max(1, Number(e.target.value) || 1))}
            className="bf-input bf-input--sm bogo-qty__input"
          />
          <span className="bogo-qty__hint">
            How many of X the customer must buy before the offer applies.
          </span>
        </div>
      </div>

      {products.length > 0 && (
        <div className="bogo-sec__prods">
          {products.map(p => (
            <div key={p.productId} className="bf-product-row bf-product-row--sm bogo-prod">
              <ProductThumb image={p.image} size="sm" />
              <div className="bf-product-info">
                <div className="bf-product-title">{p.title}</div>
              </div>
              <button className="bf-btn--icon" onClick={() => onRemove(p.productId)}><IconClose /></button>
            </div>
          ))}
        </div>
      )}

      <div className="bogo-sec__foot">
        <button
          className={`bf-btn bf-btn--full ${isAll ? 'bogo-buy-btn--all' : 'bogo-buy-btn--active'}`}
          disabled={isAll}
          onClick={onOpenPicker}
        >
          {!isAll && <IconPlus />}
          {isAll ? 'Applied to all products' : products.length ? 'Change products' : 'Select products'}
        </button>
      </div>
    </div>
  );
}

function BogoGetSection({ products, onOpenPicker, onRemove, onReorder, getQty, onGetQtyChange }) {
  // Index being dragged, and the row it is hovering over. Transient UI state,
  // so it lives here rather than in the form.
  const [dragIdx, setDragIdx] = useState(null);
  const [overIdx, setOverIdx] = useState(null);

  const endDrag = () => { setDragIdx(null); setOverIdx(null); };

  const handleDrop = (to) => {
    if (dragIdx !== null && dragIdx !== to) onReorder(dragIdx, to);
    endDrag();
  };

  // Dragging is pointer-only, so the handle also takes the arrow keys —
  // otherwise reordering would be impossible from the keyboard.
  const handleKey = (e, i) => {
    if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); onReorder(i, i - 1); }
    if (e.key === 'ArrowDown' && i < products.length - 1) { e.preventDefault(); onReorder(i, i + 1); }
  };

  return (
    <div className="bogo-sec">
      <div className={`bogo-sec__hd${products.length ? ' bogo-sec__hd--sep' : ''}`}>
        <div className="bogo-sec__title">Customer gets (Y)</div>
        <div className="bogo-sec__sub--sm">
          Select the reward products the customer receives. Drag to reorder them.
        </div>

        <div className="bogo-qty">
          <label className="bf-label--sm">Reward quantity</label>
          <input
            type="number" min={1} value={getQty}
            onChange={e => onGetQtyChange(Math.max(1, Number(e.target.value) || 1))}
            className="bf-input bf-input--sm bogo-qty__input"
          />
          <span className="bogo-qty__hint">
            How many of Y the customer receives at the discounted price.
          </span>
        </div>
      </div>

      {products.length > 0 && (
        <div className="bogo-sec__prods">
          {products.map((p, i) => (
            <div
              key={p.productId}
              className={
                'bf-product-row bf-product-row--sm bogo-prod'
                + (dragIdx === i ? ' bogo-prod--dragging' : '')
                + (overIdx === i && dragIdx !== i ? ' bogo-prod--over' : '')
              }
              draggable
              onDragStart={e => { setDragIdx(i); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOverIdx(i); }}
              onDragLeave={() => setOverIdx(o => (o === i ? null : o))}
              onDrop={e => { e.preventDefault(); handleDrop(i); }}
              onDragEnd={endDrag}
            >
              <span
                className="bogo-prod__grip"
                tabIndex={0}
                role="button"
                aria-label={`Reorder ${p.title}. Use the arrow keys to move it.`}
                onKeyDown={e => handleKey(e, i)}
                title="Drag to reorder"
              >
                <IconDrag />
              </span>
              <ProductThumb image={p.image} size="sm" />
              <div className="bf-product-info">
                <div className="bf-product-title">{p.title}</div>
                {p.price > 0 && <div className="bf-product-price">${p.price?.toFixed(2)}</div>}
              </div>
              <button className="bf-btn--icon" onClick={() => onRemove(p.productId)}><IconClose /></button>
            </div>
          ))}
        </div>
      )}

      <div className="bogo-sec__foot">
        <button className="bf-btn bf-btn--primary bf-btn--full" onClick={onOpenPicker}>
          <IconPlus /> {products.length ? 'Add more products' : 'Select products'}
        </button>
      </div>
    </div>
  );
}

function BogoDiscountSection({ discountType, discountValue, currency, onChange }) {
  const isFree = discountType === 'free';
  return (
    <div className="bogo-sec">
      <div className="bogo-sec__hd">
        <div className="bogo-sec__title bogo-sec__title--mb">Discount</div>
        <div className={`bogo-disc-grid ${isFree ? 'bogo-disc-grid--one' : 'bogo-disc-grid--two'}`}>
          <div>
            <label className="bf-label">Type</label>
            <SelectWrap value={discountType} onChange={e => onChange('discountType', e.target.value)}>
              <option value="percentage">Percentage</option>
              <option value="fixed">Fixed amount</option>
              <option value="free">Free</option>
            </SelectWrap>
          </div>
          {!isFree && (
            <div>
              <label className="bf-label">Value</label>
              <div className="bf-input-sfx">
                <input
                  type="number"
                  value={discountValue}
                  min={0}
                  onChange={e => onChange('discountValue', Number(e.target.value))}
                  className="bf-input"
                />
                <span className="bf-input-sfx__text">
                  {discountType === 'percentage' ? '%' : currency}
                </span>
              </div>
            </div>
          )}
        </div>
        {isFree && (
          <div className="bogo-free-note">✓ Y products will be given at 100% discount (completely free)</div>
        )}
      </div>
    </div>
  );
}

function BogoSelectionRules({ selectionRule, onChange, rewards, preselectedId, onPreselectChange }) {
  const types = [
    {
      v: 'multiple',
      l: 'Allow multiple selections',
      d: 'Customers can add both “Add-on A” and “Add-on B” to their cart',
    },
    {
      v: 'single',
      l: 'Restrict to a single selection',
      d: 'Customers are restricted to adding only “Add-on A” or “Add-on B” to their cart, but not both',
    },
  ];

  return (
    <div className="bogo-sec">
      <div className="bogo-sec__hd">
        <div className="bogo-sec__title bogo-sec__title--mb">Selection rules</div>

        <div className="adv-panels">
          <AdvPanel title="Selection type" defaultOpen>
            <div className="bogo-ruleset">
              {types.map(t => (
                <label key={t.v} className="bogo-rule">
                  <input
                    type="radio" name="bogo_sel_type" value={t.v}
                    checked={selectionRule === t.v}
                    onChange={() => onChange(t.v)}
                  />
                  <div>
                    <div className="bogo-rule__label">{t.l}</div>
                    <div className="bogo-rule__desc">{t.d}</div>
                  </div>
                </label>
              ))}
            </div>
          </AdvPanel>

          <AdvPanel title="Preselected items" defaultOpen>
            <div className="bogo-ruleset">
              <label className="bogo-rule">
                <input
                  type="radio" name="bogo_presel" value=""
                  checked={!preselectedId}
                  onChange={() => onPreselectChange('')}
                />
                <div className="bogo-rule__label">No preselected product</div>
              </label>

              {rewards.length === 0 ? (
                <p className="bf-help bogo-presel__empty">
                  Add reward products above to choose one that starts pre-ticked.
                </p>
              ) : rewards.map(p => (
                <label key={p.productId} className="bogo-rule bogo-rule--prod">
                  <input
                    type="radio" name="bogo_presel" value={p.productId}
                    checked={preselectedId === p.productId}
                    onChange={() => onPreselectChange(p.productId)}
                  />
                  <div className="bogo-presel__thumb">
                    {p.image
                      ? <img src={p.image} alt={p.title} />
                      : <span className="bf-thumb-emoji bf-thumb-emoji--sm">🎁</span>}
                  </div>
                  <span className="bogo-rule__label">{p.title}</span>
                </label>
              ))}
            </div>
          </AdvPanel>
        </div>
      </div>
    </div>
  );
}
// ── Shared alert block ─────────────────────────────────────────────────────────
function Alerts({ error, onClearError, success }) {
  if (!error && !success) return null;
  return (
    <div className="bf-alerts">
      {error && (
        <div className="bf-alert bf-alert--error">
          {error}
          <button className="bf-btn--icon bf-btn--icon-danger" onClick={onClearError}><IconClose /></button>
        </div>
      )}
      {success && <div className="bf-alert bf-alert--success">✓ Bundle saved! Redirecting…</div>}
    </div>
  );
}

// ── PresentationCards ─────────────────────────────────────────────────────────
const PRES_OPTS = [
  {
    id:    'bundle',
    label: 'Bundle splits into items',
    sub:   'Cart transform',
    Diagram: () => (
      <div className="pres-diag">
        <div className="pres-diag__row pres-diag__row--head">
          <div className="pres-diag__icon pres-diag__icon--box" />
          <span className="pres-diag__name">Bundle</span>
          <span className="pres-diag__orig">$200.00</span>
          <span className="pres-diag__price">$100.00</span>
        </div>
        <div className="pres-diag__row pres-diag__row--child">
          <span className="pres-diag__arrow">↳</span>
          <span className="pres-diag__child-lbl">1x Product A</span>
        </div>
        <div className="pres-diag__row pres-diag__row--child">
          <span className="pres-diag__arrow">↳</span>
          <span className="pres-diag__child-lbl">1x Product B</span>
        </div>
      </div>
    ),
  },
  {
    id:    'separate',
    label: 'Separate line items',
    sub:   'Multi BAP',
    Diagram: () => (
      <div className="pres-diag">
        <div className="pres-diag__row">
          <div className="pres-diag__icon pres-diag__icon--shirt" />
          <span className="pres-diag__name">Product A</span>
          <span className="pres-diag__orig">$50.00</span>
          <span className="pres-diag__price">$25.00</span>
        </div>
        <div className="pres-diag__row">
          <div className="pres-diag__icon pres-diag__icon--pants" />
          <span className="pres-diag__name">Product B</span>
          <span className="pres-diag__orig">$150.00</span>
          <span className="pres-diag__price">$75.00</span>
        </div>
      </div>
    ),
  },
  {
    id:    'single',
    label: 'Single product',
    sub:   'Single BAP',
    Diagram: () => (
      <div className="pres-diag">
        <div className="pres-diag__row">
          <div className="pres-diag__icon pres-diag__icon--box" />
          <span className="pres-diag__name">Bundle</span>
          <span className="pres-diag__orig">$200.00</span>
          <span className="pres-diag__price">$100.00</span>
        </div>
      </div>
    ),
  },
];

function PresentationCards({ value, onChange }) {
  return (
    <div className="pres-cards">
      {PRES_OPTS.map(opt => {
        const sel = value === opt.id;
        return (
          <div
            key={opt.id}
            className={`pres-card${sel ? ' pres-card--sel' : ''}`}
            onClick={() => onChange(opt.id)}
          >
            <div className="pres-card__top">
              <div className={`pres-card__radio${sel ? ' pres-card__radio--sel' : ''}`}>
                {sel && <div className="pres-card__dot" />}
              </div>
              <span className="pres-card__label">{opt.label}</span>
            </div>
            <opt.Diagram />
            <div className="pres-card__foot">
              {opt.sub} <IconInfo />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── FixedBundlePreview ────────────────────────────────────────────────────────
function FixedBundlePreview({
  products, currency, discType, discValue, name, heroImageUrl,
  discountScope = 'bundle', discountProductIds = [],
  variantsAllowed = false, variantSelector = 'dropdown',
}) {
  const lineTotal = p => parseFloat(p.price || 0) * (p.quantity || 1);
  const total = products.reduce((s, p) => s + lineTotal(p), 0);
  const isDiscounted = p => discountScope !== 'specific' || discountProductIds.includes(p.productId);
  // The discount base is only the price of the item(s) it actually applies to.
  const discountBase = discountScope === 'specific'
    ? products.filter(isDiscounted).reduce((s, p) => s + lineTotal(p), 0)
    : total;
  const disc  = discType === 'none' || !discValue ? 0 : discType === 'percentage'
    ? discountBase * (discValue / 100)
    : Math.min(discValue, discountBase);
  const net   = total - disc;
  const heroImg = heroImageUrl || products[0]?.image || '';

  return (
    <div className="vol-prev">
      <div className="vol-prev__hero">
        {heroImg
          ? <img src={heroImg} alt="" className="vol-prev__hero-img" />
          : <div className="vol-prev__hero-empty">📦</div>}
      </div>

      <div className="vol-prev__bar">
        <span className="vol-prev__bar-name">{name || 'Fixed bundle'}</span>
        <span className="vol-prev__bar-price">{currency}{net.toFixed(2)}</span>
      </div>

      <div className="vol-prev__widget">
        <div className="vol-prev__widget-title-row">
          <div className="vol-prev__widget-title">Bundle &amp; save</div>
        </div>

        {products.length === 0 ? (
          <div className="fp-prev__empty">Add products to see preview</div>
        ) : (
          <>
            {products.map(p => (
              <div key={p.productId} className="vol-prev__item">
                <div className="vol-prev__item-thumb">
                  {p.image
                    ? <img src={p.image} alt="" />
                    : <span className="bf-thumb-emoji bf-thumb-emoji--sm">📦</span>}
                </div>
                <div className="vol-prev__item-main">
                  <span className="vol-prev__item-name">{p.title}</span>
                  {/* Illustrative only — the real option list is fetched live on the storefront. */}
                  {variantsAllowed && (
                    variantSelector === 'swatches' ? (
                      <div className="vol-prev__swatches vol-prev__swatches--item">
                        {['#111827', '#dc2626', '#2563eb'].map((c, i) => (
                          <span
                            key={c}
                            className={`vol-prev__swatch${i === 0 ? ' vol-prev__swatch--sel' : ''}`}
                            style={{ background: c }}
                          />
                        ))}
                      </div>
                    ) : (
                      <select className="vol-prev__variant-select vol-prev__variant-select--item" disabled>
                        <option>Select variant</option>
                      </select>
                    )
                  )}
                </div>
                {discountScope === 'specific' && disc > 0 && (
                  isDiscounted(p)
                    ? <span className="vol-prev__item-tag vol-prev__item-tag--on">Discounted</span>
                    : <span className="vol-prev__item-tag">Full price</span>
                )}
                <span className="vol-prev__item-price">{currency}{parseFloat(p.price || 0).toFixed(2)}</span>
              </div>
            ))}

            <div className="vol-prev__total-row">
              <span className="vol-prev__opt-name">Total</span>
              <span className="vol-prev__opt-r">
                {disc > 0 && <span className="vol-prev__orig">{currency}{total.toFixed(2)}</span>}
                <span className="vol-prev__price">{currency}{net.toFixed(2)}</span>
              </span>
            </div>

            <button className="vol-prev__cta">Add bundle to cart</button>
          </>
        )}
      </div>
    </div>
  );
}

// ── App-embed banner ───────────────────────────────────────────────────────────
// A saved bundle still shows nothing until the theme app embed is switched on.
// Merchants hit this constantly, so say it on the bundle page itself rather
// than leaving them to discover an empty product page.
function AppEmbedBanner({ setup }) {
  if (!setup || setup.widgetSeen) return null;
  return (
    <div className="bf-container">
      <div className="embed-banner">
        <div className="embed-banner__icon">⚠️</div>
        <div className="embed-banner__body">
          <div className="embed-banner__title">One step left before shoppers can see this</div>
          <p className="embed-banner__text">
            BundleBoost needs switching on in your theme. Until then the bundle is saved
            here but stays hidden on your storefront.
          </p>
          <ol className="embed-banner__steps">
            <li>Open the theme editor below</li>
            <li>Enable <strong>BundleBoost Widget</strong> under App embeds, then hit Save</li>
          </ol>
        </div>
        <button
          className="embed-banner__btn"
          onClick={() => setup.themeEditorUrl && window.open(setup.themeEditorUrl, '_top')}
          disabled={!setup.themeEditorUrl}
        >
          Open theme editor
        </button>
      </div>
    </div>
  );
}

// ── Shared header + alerts wrapper ───────────────────────────────────────────────
function PageShell({
  children, isEditing, selTypeName, pickerOpen, products,
  onAddProduct, onClosePicker, onBack, saving, onSave, error, onClearError, success,
  bundleId,
}) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  // Support requests start with "which bundle?", so make the id one click away.
  const copyId = async () => {
    if (!bundleId) return;
    try {
      await navigator.clipboard.writeText(String(bundleId));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) { /* clipboard blocked — nothing useful to show */ }
  };
  return (
    <div className="bf-page">
      {pickerOpen && (
        <ProductPicker
          selectedIds={products.map(p => p.productId)}
          onAdd={onAddProduct}
          onClose={onClosePicker}
        />
      )}
      <div className="bf-header">
        <div className="bf-header__left">
          {!isEditing && (
            <button className="bf-back-btn" onClick={onBack}><IconBack /></button>
          )}
          <span className="bf-header__title">
            {isEditing ? 'Edit bundle' : `Create ${selTypeName}`}
          </span>
        </div>
        <div className="bf-header__right">
          {isEditing && bundleId && (
            <Button onClick={copyId}>{copied ? 'Copied' : 'Copy bundle ID'}</Button>
          )}
          <Button onClick={() => navigate('/bundles')}>Discard</Button>
          <Button variant="primary" loading={saving} onClick={onSave}>Save</Button>
        </div>
      </div>
      <Alerts error={error} onClearError={onClearError} success={success} />
      {children}
    </div>
  );
}

// ── A/B test modal ───────────────────────────────────────────────────────────
function ABTestModal({ bundleId, currency, currentTitle, currentDiscountType, currentDiscountValue, onClose }) {
  const [loading, setLoading] = useState(true);
  const [test, setTest] = useState(null);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Setup-form state (only used when there's no test yet)
  const [variantTitle, setVariantTitle] = useState('');
  const [variantDiscType, setVariantDiscType] = useState(currentDiscountType || 'percentage');
  const [variantDiscValue, setVariantDiscValue] = useState(currentDiscountValue ?? 10);
  const [split, setSplit] = useState(50);

  const load = useCallback(() => {
    setLoading(true);
    getAbTest(bundleId)
      .then(r => { setTest(r.data.test); setStats(r.data.stats || null); })
      .catch(() => setError('Failed to load A/B test'))
      .finally(() => setLoading(false));
  }, [bundleId]);

  useEffect(() => { load(); }, [load]);

  const start = async () => {
    if (!variantTitle.trim() && Number(variantDiscValue) === Number(currentDiscountValue)) {
      setError('Change the title or the discount value so there\'s something to test.');
      return;
    }
    setBusy(true); setError(null);
    try {
      await startAbTest(bundleId, {
        trafficSplitB: Number(split),
        variant: {
          displayTitle: variantTitle.trim() || undefined,
          discountType: variantDiscType,
          discountValue: Number(variantDiscValue),
        },
      });
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to start test');
    } finally {
      setBusy(false);
    }
  };

  const stop = async (applyWinner) => {
    setBusy(true); setError(null);
    try {
      await stopAbTest(bundleId, applyWinner);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to stop test');
    } finally {
      setBusy(false);
    }
  };

  const fmtPct = (v) => `${(v || 0).toFixed(1)}%`;
  const leader = stats && (stats.B.conversionRate > stats.A.conversionRate ? 'B' : stats.A.conversionRate > stats.B.conversionRate ? 'A' : null);

  return (
    <div className="picker-overlay" onClick={onClose}>
      <div className="picker-modal abtest-modal" onClick={e => e.stopPropagation()}>
        <div className="picker-header">
          <span className="picker-header__title">A/B test</span>
          <button className="bf-btn--icon" onClick={onClose}><IconClose /></button>
        </div>

        <div className="abtest-body">
          {loading ? (
            <div className="picker-loading"><div className="picker-spinner" /><div className="picker-loading__txt">Loading…</div></div>
          ) : error && !test ? (
            <div className="picker-empty">{error}</div>
          ) : !test || test.status === 'completed' ? (
            <>
              {test?.status === 'completed' && (
                <div className="abtest-prev-result">
                  Previous test ended{test.winner ? ` — variant ${test.winner} won` : ''}.
                </div>
              )}
              <p className="bf-help bf-help--mb12">
                Split traffic between your current bundle (A) and a variant (B) to see which converts better.
              </p>

              <div className="bf-form-row">
                <label className="bf-label">Variant B title <span className="bf-label-opt">(optional)</span></label>
                <input className="bf-input" value={variantTitle} onChange={e => setVariantTitle(e.target.value)}
                  placeholder={currentTitle || 'Try a different title'} />
              </div>

              <div className="opt-card__row1" style={{ marginTop: 4 }}>
                <div className="opt-card__field opt-card__field--grow">
                  <label className="bf-label--sm">Variant B discount type</label>
                  <SelectWrap value={variantDiscType} onChange={e => setVariantDiscType(e.target.value)}>
                    <option value="percentage">Percentage discount</option>
                    <option value="fixed">Fixed amount off</option>
                  </SelectWrap>
                </div>
                <div className="opt-card__field">
                  <label className="bf-label--sm">Value</label>
                  <div className="bf-input-sfx">
                    <input type="number" min={0} className="bf-input" value={variantDiscValue}
                      onChange={e => setVariantDiscValue(e.target.value)} />
                    <span className="bf-input-sfx__text">{variantDiscType === 'fixed' ? currency : '%'}</span>
                  </div>
                </div>
              </div>

              <div className="bf-form-row">
                <label className="bf-label">Traffic to variant B: {split}%</label>
                <input type="range" min={10} max={90} value={split} onChange={e => setSplit(e.target.value)}
                  className="abtest-slider" />
              </div>

              {error && <div className="bf-alert bf-alert--error">{error}</div>}

              <Button variant="primary" fullWidth loading={busy} onClick={start}>Start test</Button>
            </>
          ) : (
            <>
              <div className="abtest-results">
                {['A', 'B'].map(v => (
                  <div key={v} className={`abtest-col${leader === v ? ' abtest-col--leader' : ''}`}>
                    <div className="abtest-col__hd">
                      Variant {v}{v === 'B' ? ' (test)' : ' (original)'}
                      {leader === v && <span className="abtest-col__badge">Leading</span>}
                    </div>
                    <div className="abtest-stat"><span>{stats[v].views}</span> views</div>
                    <div className="abtest-stat"><span>{stats[v].cartAdds}</span> added to cart</div>
                    <div className="abtest-stat"><span>{fmtPct(stats[v].conversionRate)}</span> conversion</div>
                    <div className="abtest-stat"><span>{stats[v].purchases}</span> purchases</div>
                    <div className="abtest-stat"><span>{currency}{stats[v].revenue.toFixed(2)}</span> revenue</div>
                  </div>
                ))}
              </div>
              <p className="bf-help bf-help--mb12">
                Started {new Date(test.startedAt).toLocaleDateString()}. Stopping lets you keep the original, switch everyone to variant B, or just end the test with no change.
              </p>
              {error && <div className="bf-alert bf-alert--error">{error}</div>}
              <div className="del-confirm__btns" style={{ width: '100%' }}>
                <Button onClick={() => stop(null)} disabled={busy}>Just stop</Button>
                <Button onClick={() => stop('A')} disabled={busy}>Keep original (A)</Button>
                <Button variant="primary" onClick={() => stop('B')} loading={busy}>Apply variant B</Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Shared sidebar ──────────────────────────────────────────────────────────────
function Sidebar({
  preview, isActive, onActiveChange,
  bundleId, isEditing, currency, currentTitle, currentDiscountType, currentDiscountValue,
  bundleType, previewVars, schedule,
}) {
  const navigate = useNavigate();
  const [showAbModal, setShowAbModal] = useState(false);
  const [device, setDevice] = useState('desktop');

  const goToCustomize = () => {
    let shop = '';
    try { shop = localStorage.getItem('bb_shop') || ''; } catch {}
    const type = bundleType === 'mix_match' ? 'mix_match' : (bundleType || 'fixed');
    navigate(`/customization?type=${type}${shop ? `&shop=${shop}` : ''}`);
  };

  return (
    <div className="bf-grid__sidebar">
      <div className="sidebar-card sidebar-status">
        <div className="sidebar-card__title">Status</div>
        <Select
          label="Status"
          labelHidden
          options={[
            { label: 'Active', value: 'active' },
            { label: 'Draft', value: 'draft' },
          ]}
          value={isActive ? 'active' : 'draft'}
          onChange={v => onActiveChange(v === 'active')}
        />
        {/* The toggle above is the merchant's intent; this is what shoppers
            actually get right now once the scheduled window is applied. */}
        {schedule && schedule.key !== 'active' && (
          <div className={`sched-note sched-note--${schedule.key}`}>
            <span className={`sched-note__dot sched-note__dot--${schedule.key}`} />
            <span>
              {schedule.key === 'scheduled'
                ? <>Scheduled — goes live {formatWhen(schedule.at)}</>
                : <>Expired — ended {formatWhen(schedule.at)}</>}
            </span>
          </div>
        )}
        {schedule && schedule.key === 'active' && schedule.until && (
          <div className="sched-note sched-note--active">
            <span className="sched-note__dot sched-note__dot--active" />
            <span>Live now — ends {formatWhen(schedule.until)}</span>
          </div>
        )}
        <div className="sidebar-status__divider" />
        <Button fullWidth disabled={!isEditing} onClick={() => setShowAbModal(true)}>
          {isEditing ? 'Run A/B test' : 'Save bundle to enable A/B test'}
        </Button>
      </div>
      <div className="sidebar-preview">
        <div className="sidebar-preview__hd">
          <span className="sidebar-preview__title">Preview</span>
          <div className="sidebar-preview__actions">
            <button className="sidebar-preview__customize" onClick={goToCustomize}>Customize</button>
            {/* Shoppers mostly arrive on mobile, so the preview can be checked
                at phone width without leaving the form. */}
            <div className="preview-device">
              <button
                type="button"
                className={`preview-device__btn${device === 'desktop' ? ' preview-device__btn--on' : ''}`}
                onClick={() => setDevice('desktop')}
                title="Desktop preview" aria-pressed={device === 'desktop'}
              >
                <IconDesktop />
              </button>
              <button
                type="button"
                className={`preview-device__btn${device === 'mobile' ? ' preview-device__btn--on' : ''}`}
                onClick={() => setDevice('mobile')}
                title="Mobile preview" aria-pressed={device === 'mobile'}
              >
                <IconMobile />
              </button>
            </div>
          </div>
        </div>
        <div
          className={`sidebar-preview__body sidebar-preview__body--${device}`}
          style={previewVars}
        >
          {preview}
        </div>
      </div>

      {showAbModal && (
        <ABTestModal
          bundleId={bundleId}
          currency={currency}
          currentTitle={currentTitle}
          currentDiscountType={currentDiscountType}
          currentDiscountValue={currentDiscountValue}
          onClose={() => setShowAbModal(false)}
        />
      )}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────
export default function BundleForm() {
  const navigate  = useNavigate();
  const { id }    = useParams();
  const isEditing = Boolean(id);
  const currency  = useCurrency();

  // UI state
  const [step,          setStep]          = useState(isEditing ? 2 : 1);
  const [loading,       setLoading]       = useState(isEditing);
  const [saving,        setSaving]        = useState(false);
  const [deleting,      setDeleting]      = useState(false);
  const [error,         setError]         = useState(null);
  const [success,       setSuccess]       = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickerOpen,    setPickerOpen]    = useState(false);
  const [showOnPage,    setShowOnPage]    = useState(true);

  // Bundle fields
  const [title,         setTitle]         = useState('');
  const [bundleType,    setBundleType]    = useState('volume');
  const [discountCode,  setDiscountCode]  = useState('');
  const [isActive,      setIsActive]      = useState(true);
  const [presentation,  setPresentation]  = useState('separate');
  const [products,      setProducts]      = useState([]);
  const [discountTiers, setDiscountTiers] = useState(() => DEFAULT_VOLUME_TIERS.map(t => ({ ...t })));

  // BOGO-specific
  const [bogoTemplate,      setBogoTemplate]      = useState('addons');
  const [triggerType,       setTriggerType]       = useState('specific');
  const [triggerProducts,   setTriggerProducts]   = useState([]);
  const [rewardProducts,    setRewardProducts]    = useState([]);
  const [bogoDiscountType,  setBogoDiscountType]  = useState('free');
  const [bogoDiscountValue, setBogoDiscountValue] = useState(0);
  const [bogoSelRule,       setBogoSelRule]       = useState('multiple');
  const [bogoPreselectedId, setBogoPreselectedId] = useState('');
  // Mix & match: the groups customers choose from, and whether the discount is
  // one flat value or the tiered table.
  const [sections,          setSections]          = useState([]);
  const [discountMode,      setDiscountMode]      = useState('single');
  const [sectionPickerIdx,  setSectionPickerIdx]  = useState(null);
  const [bogoBuyQty,        setBogoBuyQty]        = useState(1);
  const [bogoGetQty,        setBogoGetQty]        = useState(1);
  const [pickerTarget,      setPickerTarget]      = useState(null);
  const [bogoDisplayTitle,  setBogoDisplayTitle]  = useState('Buy X Get Y');
  const [bogoSubtitle,      setBogoSubtitle]      = useState('');

  // Fixed bundle specific
  const [fixedDiscType,  setFixedDiscType]  = useState('percentage');
  const [fixedDiscValue, setFixedDiscValue] = useState(10);
  const [discAppOpen,       setDiscAppOpen]       = useState(true);
  const [discountScope,     setDiscountScope]     = useState('bundle'); // 'bundle' | 'specific'
  const [discountProductIds, setDiscountProductIds] = useState([]);
  const toggleDiscountProduct = (pid) => setDiscountProductIds(prev =>
    prev.includes(pid) ? prev.filter(id => id !== pid) : [...prev, pid]
  );

  // Volume / general advanced state
  const [appliesToType,    setAppliesToType]    = useState('all');
  const [bundleDisplayTitle, setBundleDisplayTitle] = useState('');
  const [description,      setDescription]      = useState('');
  // Media: the bundle's images, in order — each entry is either an included
  // product's image (keyed by productId) or a locally-uploaded one (keyed by
  // "upload:<id>"). The first entry is the "hero" image used everywhere a
  // single image is needed (live preview, storefront widget).
  const [selectedMediaIds, setSelectedMediaIds]  = useState([]);
  const [customMedia,      setCustomMedia]       = useState([]); // [{ id, url }] — uploaded images
  // Transient tick-box selection used only for bulk actions ("Delete media").
  const [checkedMedia,     setCheckedMedia]      = useState([]);
  const fileInputRef = useRef(null);
  const toggleMediaChecked = (key) => setCheckedMedia(prev =>
    prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
  );

  // How many thumbnail columns currently fit beside the hero. The grid auto-fills
  // columns to span the full width, so this is measured rather than assumed — it
  // decides when the thumbnails have filled the two rows alongside the hero and
  // "Add Images" should move to its own row underneath.
  const mediaWrapRef = useRef(null);
  const [thumbCols, setThumbCols] = useState(2);
  useEffect(() => {
    const el = mediaWrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const MEDIA_HERO = 220, MEDIA_TILE = 96, MEDIA_GAP = 12;
    const measure = () => {
      const avail = el.clientWidth - MEDIA_HERO - MEDIA_GAP;
      setThumbCols(Math.max(1, Math.floor((avail + MEDIA_GAP) / (MEDIA_TILE + MEDIA_GAP))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [products.length, customMedia.length]);

  // Downscale + compress an uploaded image client-side (no upload backend exists
  // yet, so images are stored inline as data URLs — keep them small).
  const readImageFile = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('decode failed'));
      img.onload = () => {
        const MAX_DIM = 1200;
        const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  const handleFilesSelected = async (e) => {
    const files = Array.from(e.target.files || []).filter(f => f.type.startsWith('image/'));
    e.target.value = ''; // reset so picking the same file again still fires onChange
    if (!files.length) return;
    const results = await Promise.allSettled(files.map(readImageFile));
    const added = results
      .filter(r => r.status === 'fulfilled')
      .map(r => ({ id: `u${Date.now()}${Math.random().toString(36).slice(2, 7)}`, url: r.value }));
    if (!added.length) return;
    setCustomMedia(prev => [...prev, ...added]);
    setSelectedMediaIds(prev => [...prev, ...added.map(m => `upload:${m.id}`)]);
  };
  // Bulk "Delete media" — drops the ticked images from the bundle's media (and
  // discards any uploaded file behind them, which nothing else references).
  const deleteCheckedMedia = () => {
    setSelectedMediaIds(prev => prev.filter(k => !checkedMedia.includes(k)));
    setCustomMedia(prev => prev.filter(m => !checkedMedia.includes(`upload:${m.id}`)));
    setCheckedMedia([]);
  };

  // Resolve the ordered media keys into the tiles the grid renders. Anything
  // whose source has since disappeared (product removed, upload deleted) is
  // skipped rather than rendered as a broken tile.
  const productsById = new Map(products.map(p => [p.productId, p]));
  const uploadsById  = new Map(customMedia.map(m => [m.id, m]));
  const mediaCandidates = selectedMediaIds.map(key => {
    if (key.startsWith('upload:')) {
      const up = uploadsById.get(key.slice(7));
      return up ? { key, url: up.url, label: 'Uploaded image', kind: 'upload' } : null;
    }
    const p = productsById.get(key);
    return p ? { key, url: p.image, label: p.title, kind: 'product' } : null;
  }).filter(Boolean);
  // Product images not in the media list yet — what "Add media from included products" pulls in.
  const unusedProductMedia = products.filter(p => p.image && !selectedMediaIds.includes(p.productId));
  const heroCandidate = mediaCandidates[0];
  const heroImageUrl = heroCandidate?.url || '';
  // Kept for the save payload / storefront widget's existing product-order logic —
  // only meaningful when the hero is actually one of the included products.
  const heroProductId = heroCandidate?.kind === 'product' ? heroCandidate.key : '';

  // The shop's saved widget appearance, so the preview shows the same colours
  // the storefront will. Re-fetched on focus so saving on the Customization
  // page is reflected as soon as you come back here.
  const [customizationMap, setCustomizationMap] = useState(null);
  const [setup, setSetup] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      getCustomization()
        .then(res => { if (alive) setCustomizationMap(res.data.customization || null); })
        .catch(() => {});
      getSetupStatus()
        .then(res => { if (alive) setSetup(res.data || null); })
        .catch(() => {});
    };
    load();
    window.addEventListener('focus', load);
    return () => { alive = false; window.removeEventListener('focus', load); };
  }, []);
  const previewVars = customizationVars(customizationMap?.[bundleType]);


  // "Generate with AI" — a quick starting point built from the bundle's own
  // products rather than a real AI call (no generation API is wired up yet).
  const generateTitleFromProducts = () => {
    if (!products.length) return;
    const names = products.map(p => p.title).filter(Boolean);
    const gen = names.length === 1
      ? names[0]
      : names.length === 2
        ? `${names[0]} & ${names[1]} Bundle`
        : `${names[0]} + ${names.length - 1} More — Bundle Set`;
    setBundleDisplayTitle(gen.slice(0, 255));
  };
  const generateDescriptionFromProducts = () => {
    if (!products.length) return;
    const items = products.map(p => `<li>${p.title}${p.quantity > 1 ? ` × ${p.quantity}` : ''}</li>`).join('');
    setDescription(`<p>Get more value with this bundle, featuring:</p><ul>${items}</ul><p>Add it to your cart in one click and save.</p>`);
  };
  const [variantsAllowed,  setVariantsAllowed]  = useState(false);
  const [variantSelector,  setVariantSelector]  = useState('dropdown');
  const [discountLabelText, setDiscountLabelText] = useState('BUNDLE');
  const [showPricePerItem, setShowPricePerItem] = useState(false);
  const [hideCompareAt,    setHideCompareAt]    = useState(false);
  const [startDate,        setStartDate]        = useState('');
  const [startTime,        setStartTime]        = useState('');
  const [hasEndTime,       setHasEndTime]       = useState(false);
  const [endDate,          setEndDate]          = useState('');
  const [endTime,          setEndTime]          = useState('');
  // What the bundle's status resolves to right now, from the dates currently in
  // the form — so the sidebar updates as you edit rather than only after saving.
  const scheduleStatus = getBundleStatus({
    isActive,
    startAt: buildTimestamp(startDate, startTime),
    endAt:   (hasEndTime && endDate) ? new Date(`${endDate}T${endTime || '00:00'}`).toISOString() : null,
  });
  const [publishOnPos,     setPublishOnPos]     = useState(false);

  // ── Prefill a numbered default name for a brand-new bundle ───────────────────
  useEffect(() => {
    if (isEditing) return;
    getBundles()
      .then(res => {
        const existing = res.data.bundles || [];
        const used = existing
          .map(b => (b.name || '').match(/^Product Bundle #(\d+)$/))
          .filter(Boolean)
          .map(m => Number(m[1]));
        const next = used.length ? Math.max(...used) + 1 : existing.length + 1;
        setTitle(prev => prev || `Product Bundle #${next}`);
      })
      .catch(() => setTitle(prev => prev || 'Product Bundle #1'));
  }, [isEditing]);

  // ── Load bundle on edit ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!isEditing) return;
    getBundle(id)
      .then(res => {
        const b = res.data.bundle;
        setTitle(b.name || b.title || '');
        setBundleType(b.bundleType || 'volume');
        setDiscountCode(b.discountCode || '');
        setDescription(b.description || '');
        setIsActive(b.isActive !== false);
        setPresentation(b.cartPresentation || 'separate');
        setProducts(b.products || []);
        setDiscountTiers(b.discountTiers?.length ? b.discountTiers : DEFAULT_VOLUME_TIERS.map(t => ({ ...t })));
        if (b.bundleType === 'fixed' && b.discountTiers?.length) {
          setFixedDiscType(b.discountTiers[0].discountType || 'percentage');
          setFixedDiscValue(b.discountTiers[0].discountValue ?? 10);
        }
        setDiscountScope(b.discountScope === 'specific' ? 'specific' : 'bundle');
        setDiscountProductIds(b.discountProductIds || []);
        setBundleDisplayTitle(b.displayTitle || '');
        setCustomMedia((b.customMedia || []).map(m => ({ id: m.id, url: m.url })));
        setSelectedMediaIds(b.mediaProductIds?.length ? b.mediaProductIds : (b.heroProductId ? [b.heroProductId] : []));
        setAppliesToType(b.appliesToType || 'specific');
        setVariantsAllowed(b.variantsAllowed || false);
        setVariantSelector(b.variantSelector || 'dropdown');
        setDiscountLabelText(b.discountLabel || 'BUNDLE');
        setShowPricePerItem(b.showPricePerItem || false);
        setHideCompareAt(b.hideCompareAtPrice || false);
        const [sDate, sTime] = splitDateTime(b.startAt);
        setStartDate(sDate); setStartTime(sTime);
        const [eDate, eTime] = splitDateTime(b.endAt);
        setHasEndTime(Boolean(b.endAt));
        setEndDate(eDate); setEndTime(eTime);
        if (b.bundleType === 'bogo') {
          setBogoTemplate(b.bogoTemplate || 'addons');
          setTriggerType(b.triggerType || 'specific');
          setTriggerProducts(b.triggerProducts || []);
          setRewardProducts(b.rewardProducts || []);
          setBogoDiscountType(b.bogoDiscountType || 'free');
          setBogoDiscountValue(b.bogoDiscountValue ?? 0);
          // 'choose'/'required' are the old names for the same setting.
        setBogoSelRule(normaliseSelRule(b.bogoSelRule));
        setBogoPreselectedId(b.bogoPreselectedId || '');
        setSections(b.sections || []);
        setDiscountMode(b.discountMode || 'single');
        setBogoBuyQty(b.bogoBuyQty || 1);
        setBogoGetQty(b.bogoGetQty || 1);
          setBogoDisplayTitle(b.bogoDisplayTitle || 'Buy X Get Y');
          setBogoSubtitle(b.bogoSubtitle || '');
        }
      })
      .catch(() => setError('Failed to load bundle'))
      .finally(() => setLoading(false));
  }, [id, isEditing]);

  // ── Product helpers ──────────────────────────────────────────────────────────
  const shapeProduct = (p, fromGid = false) => {
    const numId   = fromGid ? p.id.replace('gid://shopify/Product/', '') : String(p.id);
    const variant = p.variants?.[0];
    const varId   = fromGid
      ? variant?.id?.replace('gid://shopify/ProductVariant/', '') || ''
      : variant ? String(variant.id) : '';
    return {
      productId: numId,
      variantId: varId,
      title:     p.title,
      price:     variant ? parseFloat(variant.price) : 0,
      quantity:  1,
      image:     p.images?.[0]?.originalSrc || p.image?.src || '',
      handle:    p.handle || '',
    };
  };

  const openProductPicker = async () => {
    if (typeof window.shopify?.resourcePicker !== 'function') { setPickerOpen(true); return; }
    try {
      const selected = await window.shopify.resourcePicker({
        type: 'product', multiple: true,
        selectionIds: products.map(p => ({ id: `gid://shopify/Product/${p.productId}` })),
      });
      if (!selected) return;
      selected.forEach(p => {
        const shaped = shapeProduct(p, true);
        if (!products.find(x => x.productId === shaped.productId))
          setProducts(prev => [...prev, shaped]);
      });
    } catch {
      setPickerOpen(true);
    }
  };

  const addProduct    = p => {
    const shaped = shapeProduct(p);
    if (!products.find(x => x.productId === shaped.productId)) {
      setProducts(prev => [...prev, shaped]);
      // A product added to the bundle brings its image into the bundle's media.
      if (shaped.image) setSelectedMediaIds(prev => prev.includes(shaped.productId) ? prev : [...prev, shaped.productId]);
    }
  };
  const removeProduct = pid => {
    setProducts(prev => prev.filter(p => p.productId !== pid));
    setSelectedMediaIds(prev => prev.filter(k => k !== pid));
    setCheckedMedia(prev => prev.filter(k => k !== pid));
  };
  const updateProdQty = (pid, q) => setProducts(prev => prev.map(p => p.productId === pid ? { ...p, quantity: Math.max(1, Number(q)) } : p));

  // ── BOGO product picker ──────────────────────────────────────────────────────
  const openBogoPicker = async target => {
    const current = target === 'trigger' ? triggerProducts : rewardProducts;
    const setter  = target === 'trigger' ? setTriggerProducts : setRewardProducts;
    if (typeof window.shopify?.resourcePicker !== 'function') {
      setPickerTarget(target); setPickerOpen(true); return;
    }
    try {
      const selected = await window.shopify.resourcePicker({
        type: 'product', multiple: true,
        selectionIds: current.map(p => ({ id: `gid://shopify/Product/${p.productId}` })),
      });
      if (!selected) return;
      setter(prev => {
        const next = [...prev];
        selected.forEach(p => {
          const shaped = shapeProduct(p, true);
          if (!next.find(x => x.productId === shaped.productId)) next.push(shaped);
        });
        return next;
      });
    } catch {
      setPickerTarget(target); setPickerOpen(true);
    }
  };

  const addBogoProduct = (target, p) => {
    const setter = target === 'trigger' ? setTriggerProducts : setRewardProducts;
    const shaped = shapeProduct(p);
    setter(prev => prev.find(x => x.productId === shaped.productId) ? prev : [...prev, shaped]);
  };

  const removeBogoProduct = (target, pid) => {
    const setter = target === 'trigger' ? setTriggerProducts : setRewardProducts;
    setter(prev => prev.filter(p => p.productId !== pid));
  };

  // Reward order is the order shoppers see the gifts in, so it's worth control.
  // Takes the item out and re-inserts it at `to`, rather than swapping a pair —
  // dragging past several rows has to land where it was dropped.
  const reorderBogoProduct = (target, from, to) => {
    const setter = target === 'trigger' ? setTriggerProducts : setRewardProducts;
    setter(prev => {
      if (from === to || from < 0 || from >= prev.length) return prev;
      const dest = Math.max(0, Math.min(prev.length - 1, to));
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(dest, 0, moved);
      return next;
    });
  };

  // ── Mix & match section helpers ──────────────────────────────────────────────
  const addSection = () => setSections(prev => [
    ...prev,
    { name: `Section ${prev.length + 1}`, quantity: 1, products: [] },
  ]);
  const updateSection = (i, field, value) => setSections(prev =>
    prev.map((sec, idx) => idx === i ? { ...sec, [field]: value } : sec));
  const removeSection = (i) => setSections(prev => prev.filter((_, idx) => idx !== i));
  const addProductToSection = (i, p) => {
    const shaped = shapeProduct(p);
    setSections(prev => prev.map((sec, idx) => idx !== i ? sec : (
      sec.products.find(x => x.productId === shaped.productId)
        ? sec
        : { ...sec, products: [...sec.products, shaped] }
    )));
  };
  const removeProductFromSection = (i, pid) => setSections(prev =>
    prev.map((sec, idx) => idx === i ? { ...sec, products: sec.products.filter(p => p.productId !== pid) } : sec));

  // ── Tier helpers ─────────────────────────────────────────────────────────────
  const addTier = () => {
    const last = discountTiers[discountTiers.length - 1];
    setDiscountTiers(prev => [
      ...prev.map(t => ({ ...t, allowExtra: false })), // clear allowExtra from previous last
      {
        quantity:          (last?.quantity || 2) + 1,
        discountType:      'percentage',
        discountValue:     Math.min((last?.discountValue || 10) + 10, 60),
        tierTitle: 'Buy {quantity}', tierLabel: '', tierTag: '', badge: '',
        selectedByDefault: false, allowExtra: false,
      },
    ]);
  };
  const removeTier = i => setDiscountTiers(prev => prev.filter((_, idx) => idx !== i));
  const updateTier = (i, f, v) => setDiscountTiers(prev => {
    const numFields  = ['quantity', 'discountValue'];
    const boolFields = ['selectedByDefault', 'allowExtra'];
    const val = numFields.includes(f) ? Number(v) : boolFields.includes(f) ? Boolean(v) : v;
    // "Selected by default" behaves like a radio — only one option can be pre-selected.
    if (f === 'selectedByDefault' && val) {
      return prev.map((t, idx) => ({ ...t, selectedByDefault: idx === i }));
    }
    const u = [...prev];
    u[i] = { ...u[i], [f]: val };
    return u;
  });

  // ── Save ─────────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!title.trim()) return setError('Bundle name is required');
    if (bundleType !== 'bogo' && !discountTiers.length) return setError('At least one discount tier is required');

    // Catch bad active dates here rather than saving a bundle that can never
    // appear. Both the storefront and the sweeper treat the window literally,
    // so an end before its start means permanently invisible, with no clue why.
    const startIso = buildTimestamp(startDate, startTime);
    const endIso   = hasEndTime ? buildTimestamp(endDate, endTime, { endOfDay: true }) : null;
    if (startDate && !startIso) return setError('Start date is not a valid date');
    if (hasEndTime && endDate && !endIso) return setError('End date is not a valid date');
    if (hasEndTime && !endDate) return setError('Set an end date, or untick "Set end time"');
    if (startIso && endIso && new Date(endIso) <= new Date(startIso)) {
      return setError('End date and time must be after the start');
    }

    setSaving(true); setError(null);
    try {
      const payload = {
        title, name: title, bundleType,
        description: description.trim(),
        discountCode: discountCode.trim(),
        isActive,
        cartPresentation: presentation,
        ...(bundleType === 'bogo'
          ? {
              triggerProducts, rewardProducts, bogoTemplate, triggerType,
              bogoDiscountType, bogoDiscountValue, bogoSelRule, bogoDisplayTitle, bogoSubtitle,
              bogoPreselectedId, bogoBuyQty, bogoGetQty,
              // BOGO offers are scheduled and labelled like every other bundle;
              // these were previously dropped, so the fields had nowhere to save to.
              discountLabel: discountLabelText.trim() || 'BUNDLE',
              startAt: buildTimestamp(startDate, startTime),
              endAt: hasEndTime ? buildTimestamp(endDate, endTime, { endOfDay: true }) : null,
            }
          : {
              // Fixed bundles configure their discount via the Type/Value fields (fixedDiscType/
              // fixedDiscValue), not the tier editor — synthesize a single-tier array from those
              // so the storefront widget (which always reads discountTiers[0]) shows the right discount.
              discountTiers: bundleType === 'fixed'
                ? [{ quantity: 1, discountType: fixedDiscType, discountValue: fixedDiscType === 'none' ? 0 : fixedDiscValue }]
                : discountTiers,
              ...(bundleType === 'fixed'
                ? {
                    discountScope,
                    discountProductIds: discountScope === 'specific' ? discountProductIds : [],
                  }
                : {}),
              products,
              ...(bundleType === 'mix_match' ? { sections, discountMode } : {}),
              displayTitle: bundleDisplayTitle.trim(),
              heroProductId,
              mediaProductIds: selectedMediaIds,
              customMedia,
              appliesToType,
              variantsAllowed, variantSelector,
              discountLabel: discountLabelText.trim() || 'BUNDLE',
              showPricePerItem, hideCompareAtPrice: hideCompareAt,
              startAt: buildTimestamp(startDate, startTime),
              endAt: hasEndTime ? buildTimestamp(endDate, endTime, { endOfDay: true }) : null,
            }),
      };
      isEditing ? await updateBundle(id, payload) : await createBundle(payload);
      setSuccess(true);
      setTimeout(() => navigate('/bundles'), 1500);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save bundle');
    } finally {
      setSaving(false);
    }
  };

  // ── Delete ───────────────────────────────────────────────────────────────────
  const handleDelete = async () => {
    setDeleting(true); setError(null);
    try {
      await deleteBundle(id);
      navigate('/bundles');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete bundle');
      setDeleting(false);
    }
  };

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="bf-spinner-center">
        <Spinner size="large" />
      </div>
    );
  }

  // ── Step 1: Choose bundle type ───────────────────────────────────────────────
  if (step === 1) return (
    <div className="bf-page">
      <div className="bf-header bf-header--nav">
        <button className="bf-back-btn" onClick={() => navigate('/bundles')}>
          <IconBack /> Bundles
        </button>
        <span className="bf-breadcrumb__sep">/</span>
        <span className="bf-breadcrumb__label">Create bundle</span>
      </div>
      <div className="bf-container--wide">
        <div className="type-select__hd">
          <h1 className="type-select__h1">Choose your bundle type</h1>
          <p className="type-select__sub">Select how you want to offer discounts to your customers</p>
        </div>
        <div className="type-select__grid">
          {BUNDLE_TYPES.map(type => (
            <TypeCard
              key={type.id}
              type={type}
              onSelect={() => {
                setBundleType(type.id);
                // BOGO defaults to the "Buy one, get add-ons" layout and drops
                // straight into configuration — the template is still
                // switchable from the form, so the extra step earned nothing.
                if (type.id === 'bogo') setBogoTemplate('addons');
                setStep(2);
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );

  // ── Step 2 (BOGO): configure BOGO ───────────────────────────────────────────
  if (step === 2 && bundleType === 'bogo') {
    const bogoPickerCurrent = pickerTarget === 'trigger' ? triggerProducts : rewardProducts;
    return (
      <div className="bf-page">
        {pickerOpen && (
          <ProductPicker
            selectedIds={bogoPickerCurrent.map(p => p.productId)}
            onAdd={p => addBogoProduct(pickerTarget, p)}
            onClose={() => { setPickerOpen(false); setPickerTarget(null); }}
          />
        )}

        <div className="bf-header">
          <div className="bf-header__left">
            <button className="bf-back-btn" onClick={() => setStep(1)}><IconBack /></button>
            <span className="bf-header__title">Create Buy X Get Y</span>
          </div>
          <div className="bf-header__right">
            <Button onClick={() => navigate('/bundles')}>Discard</Button>
            <Button variant="primary" loading={saving} onClick={handleSubmit}>Save</Button>
          </div>
        </div>

        <Alerts error={error} onClearError={() => setError(null)} success={success} />

        <div className="bf-container bf-grid">
          <div>
            <BogoBuySection
              triggerType={triggerType}
              onTriggerTypeChange={setTriggerType}
              products={triggerProducts}
              onOpenPicker={() => openBogoPicker('trigger')}
              onRemove={pid => removeBogoProduct('trigger', pid)}
              buyQty={bogoBuyQty} onBuyQtyChange={setBogoBuyQty}
            />
            <BogoGetSection
              products={rewardProducts}
              onOpenPicker={() => openBogoPicker('reward')}
              onRemove={pid => removeBogoProduct('reward', pid)}
              onReorder={(from, to) => reorderBogoProduct('reward', from, to)}
              getQty={bogoGetQty} onGetQtyChange={setBogoGetQty}
            />
            <BogoDiscountSection
              discountType={bogoDiscountType}
              discountValue={bogoDiscountValue}
              currency={currency}
              onChange={(field, val) => field === 'discountType' ? setBogoDiscountType(val) : setBogoDiscountValue(val)}
            />
            {/* Selection rules only matter when the reward is a free gift —
                for a percentage/fixed discount the shopper gets every Y item. */}
            {bogoDiscountType === 'free' && (
              <BogoSelectionRules
                selectionRule={bogoSelRule}
                onChange={setBogoSelRule}
                rewards={rewardProducts}
                preselectedId={bogoPreselectedId}
                onPreselectChange={setBogoPreselectedId}
              />
            )}

            {/* Details / Markets / Display grouped as flush collapsibles, and the
                same Advanced settings panels the other bundle types use. */}
            <div className="accordion-group">
              <Accordion title="Details">
                <div className="accordion__body-inner">
                  <div className="bf-details-row">
                  <div className="bf-form-row">
                    <label className="bf-label">Title</label>
                    <div className="bf-input-counted">
                      <input
                        value={bogoDisplayTitle} maxLength={255}
                        onChange={e => setBogoDisplayTitle(e.target.value)}
                        placeholder="e.g. Buy X Get Y"
                        className="bf-input"
                      />
                      <span className="bf-input-count">{bogoDisplayTitle.length}/255</span>
                    </div>
                  </div>
                  <div className="bf-form-row">
                    <label className="bf-label">Subtitle</label>
                    <div className="bf-input-counted">
                      <input
                        value={bogoSubtitle} maxLength={255}
                        onChange={e => setBogoSubtitle(e.target.value)}
                        placeholder="e.g. Add eligible items to unlock your reward"
                        className="bf-input"
                      />
                      <span className="bf-input-count">{bogoSubtitle.length}/255</span>
                    </div>
                  </div>
                  </div>
                  <div className="bf-form-row bf-details-name">
                    <label className="bf-label">Name</label>
                    <input
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                      placeholder="e.g. Buy one get one free"
                      className="bf-input"
                    />
                    <p className="bf-help">This name is only visible to you. It helps you identify the bundle.</p>
                  </div>
                </div>
              </Accordion>

              <Accordion title="Display on your shop">
                <div className="accordion__body-inner">
                  <label className="bf-checkbox-label">
                    <input
                      type="checkbox" checked={showOnPage}
                      onChange={e => setShowOnPage(e.target.checked)}
                      className="bf-checkbox"
                    />
                    <div>
                      <div className="bf-checkbox-title">Show this offer on product pages</div>
                      <div className="bf-help bf-help--mt3">
                        The offer appears inline on the page of each product that triggers it.
                      </div>
                    </div>
                  </label>
                </div>
              </Accordion>

              <Accordion title="Markets">
                <div className="accordion__body-inner">
                  <p className="bf-help bf-help--mb12">
                    Check your bundle setup in Markets. Contact support if you have questions.
                  </p>
                  <button
                    className="bf-btn bf-btn--secondary"
                    onClick={() => window.open('mailto:support@bundleboost.app', '_blank')}
                  >
                    Contact support
                  </button>
                </div>
              </Accordion>
            </div>

            <Accordion title="Advanced settings">
              <div className="accordion__body-inner adv-panels">
                <AdvPanel title="Discount label">
                  <div className="adv-prefix-input">
                    <span className="adv-prefix-input__px">Label:</span>
                    <input
                      value={discountLabelText}
                      onChange={e => setDiscountLabelText(e.target.value)}
                      placeholder="BUNDLE"
                      className="bf-input"
                    />
                  </div>
                </AdvPanel>

                <AdvPanel title="Active dates">
                  <div className="adv-dates-grid">
                    <div>
                      <label className="bf-label--sm">Start Date</label>
                      <div className="adv-date-wrap">
                        <span className="adv-date-wrap__icon">📅</span>
                        <input type="date" value={startDate}
                          onChange={e => setStartDate(e.target.value)}
                          className="bf-input adv-date-input" />
                      </div>
                    </div>
                    <div>
                      <label className="bf-label--sm">Start Time ({localTimeZone})</label>
                      <div className="adv-date-wrap">
                        <span className="adv-date-wrap__icon">🕐</span>
                        <input type="time" value={startTime}
                          onChange={e => setStartTime(e.target.value)}
                          className="bf-input adv-date-input" />
                      </div>
                    </div>
                  </div>
                  <label className="bf-checkbox-label adv-end-toggle">
                    <input type="checkbox" checked={hasEndTime}
                      onChange={e => setHasEndTime(e.target.checked)} className="bf-checkbox" />
                    <div>
                      <span className="bf-checkbox-title">Set end time</span>
                      <div className="bf-help bf-help--mt3">
                        By setting the end time the bundle will automatically be drafted after the end time.
                      </div>
                    </div>
                  </label>
                  {hasEndTime && (
                    <div className="adv-dates-grid adv-dates-grid--mt">
                      <div>
                        <label className="bf-label--sm">End Date</label>
                        <div className="adv-date-wrap">
                          <span className="adv-date-wrap__icon">📅</span>
                          <input type="date" value={endDate} min={startDate || undefined}
                            onChange={e => setEndDate(e.target.value)}
                            className="bf-input adv-date-input" />
                        </div>
                      </div>
                      <div>
                        <label className="bf-label--sm">End Time ({localTimeZone})</label>
                        <div className="adv-date-wrap">
                          <span className="adv-date-wrap__icon">🕐</span>
                          <input type="time" value={endTime}
                            onChange={e => setEndTime(e.target.value)}
                            className="bf-input adv-date-input" />
                        </div>
                      </div>
                    </div>
                  )}
                </AdvPanel>
              </div>
            </Accordion>

            {/* Delete */}
            {isEditing && (
              <div className="bf-delete-wrap">
                {!confirmDelete ? (
                  <Button variant="primary" tone="critical" onClick={() => setConfirmDelete(true)}>Delete bundle</Button>
                ) : (
                  <div className="del-confirm">
                    <p className="del-confirm__txt">Are you sure you want to delete this bundle? This cannot be undone.</p>
                    <div className="del-confirm__btns">
                      <Button onClick={() => setConfirmDelete(false)} disabled={deleting}>Cancel</Button>
                      <Button variant="primary" tone="critical" onClick={handleDelete} loading={deleting}>Delete bundle</Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <Sidebar
            isActive={isActive} onActiveChange={setIsActive}
            bundleId={id} isEditing={isEditing} currency={currency}
            currentTitle={bogoDisplayTitle || title}
            currentDiscountType={bogoDiscountType} currentDiscountValue={bogoDiscountValue}
            bundleType="bogo" previewVars={previewVars} schedule={scheduleStatus}
            preview={
              <BogoLivePreview
                bogoTemplate={bogoTemplate}
                triggerProducts={triggerProducts}
                rewardProducts={rewardProducts}
                currency={currency}
              />
            }
          />
        </div>
      </div>
    );
  }

  // ── Step 2: Standard bundle config ──────────────────────────────────────────
  const selType = BUNDLE_TYPES.find(t => t.id === bundleType) || BUNDLE_TYPES[0];

  // ── Fixed Bundle layout ──────────────────────────────────────────────────────
  if (bundleType === 'fixed') return (
    <PageShell
      isEditing={isEditing} selTypeName={selType.name}
      pickerOpen={pickerOpen} products={products}
      onAddProduct={addProduct} onClosePicker={() => setPickerOpen(false)}
      onBack={() => setStep(1)}
      saving={saving} onSave={handleSubmit}
      error={error} onClearError={() => setError(null)} success={success}
      bundleId={id}
    >
      <div className="bf-container bf-grid">
        <div>
          {/* Included products */}
          <div className="bf-card">
            <div className="bf-card__header">
              <div className="bf-card__title">Included products</div>
              <div className="bf-card__subtitle">Add products you want to sell together.</div>
            </div>

            {products.length > 0 && (
              <div className="fp-prod-list">
                {products.map(p => (
                  <div key={p.productId} className="fp-prod-row">
                    <span className="fp-prod-row__drag">⠿</span>
                    <ProductThumb image={p.image} size="sm" />
                    <span className="fp-prod-row__name">{p.title}</span>
                    <input
                      type="number"
                      value={p.quantity}
                      min={1}
                      onChange={e => updateProdQty(p.productId, e.target.value)}
                      className="bf-input bf-input--sm fp-prod-row__qty"
                    />
                    <button className="bf-btn--icon" onClick={() => removeProduct(p.productId)}><IconClose /></button>
                  </div>
                ))}
              </div>
            )}

            <div className="fp-prod-footer">
              <button className="bf-btn bf-btn--dark bf-btn--full" onClick={openProductPicker}>
                + Select products
              </button>
            </div>
          </div>

          {/* Discount */}
          <div className="bf-card">
            <div className="bf-card__body">
              <div className="bf-card__title bf-card__title--mb">Discount</div>
              <div className="fp-disc-row">
                <div className="fp-disc-field">
                  <label className="bf-label">Type</label>
                  <SelectWrap value={fixedDiscType} onChange={e => setFixedDiscType(e.target.value)}>
                    <option value="percentage">Percentage discount</option>
                    <option value="fixed">Fixed amount off</option>
                    <option value="none">No discount</option>
                  </SelectWrap>
                </div>
                {fixedDiscType !== 'none' && (
                  <div className="fp-disc-field">
                    <label className="bf-label">Value</label>
                    <div className="bf-input-sfx">
                      <input
                        type="number" value={fixedDiscValue} min={0}
                        onChange={e => setFixedDiscValue(Number(e.target.value))}
                        className="bf-input"
                      />
                      <span className="bf-input-sfx__text">
                        {fixedDiscType === 'percentage' ? '%' : currency}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="disc-app__divider" />

              <button type="button" className="disc-app__hd" onClick={() => setDiscAppOpen(o => !o)}>
                <span className="disc-app__hd-title">Discount application</span>
                <IconChevron up={discAppOpen} />
              </button>

              {discAppOpen && (
                <div className="disc-app__body">
                  <label className="disc-app__radio">
                    <input
                      type="radio" name="disc_scope"
                      checked={discountScope === 'bundle'}
                      onChange={() => setDiscountScope('bundle')}
                    />
                    Apply discount to the entire bundle
                  </label>
                  <label className="disc-app__radio">
                    <input
                      type="radio" name="disc_scope"
                      checked={discountScope === 'specific'}
                      onChange={() => setDiscountScope('specific')}
                    />
                    Apply discount to specific products only
                  </label>

                  {discountScope === 'specific' && (
                    products.length > 0 ? (
                      <div className="disc-app__products">
                        {products.map(p => (
                          <label key={p.productId} className="disc-app__product-row">
                            <input
                              type="checkbox" className="bf-checkbox"
                              checked={discountProductIds.includes(p.productId)}
                              onChange={() => toggleDiscountProduct(p.productId)}
                            />
                            <ProductThumb image={p.image} size="sm" />
                            <span className="fp-prod-row__name">{p.title}</span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <p className="bf-help">Add products to this bundle first, then choose which ones the discount applies to.</p>
                    )
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Details */}
          <div className="bf-card">
            <div className="bf-card__body">
              <div className="bf-card__title bf-card__title--mb">Details</div>
              <label className="bf-label">Name</label>
              <input
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Fixed bundle — Summer 2025"
                className="bf-input"
              />
              <p className="bf-help">This name is only visible to you. It helps you identify the bundle.</p>
              <div className="fp-prod-notice">
                <span className="fp-prod-notice__txt">This bundle creates a product with its own product page.</span>
                <button className="bf-btn bf-btn--secondary fp-prod-notice__btn">Disable product creation</button>
              </div>
            </div>
          </div>

          {/* Product presentation */}
          <Accordion title={<>Product presentation in cart, checkout and order <a href="#!" className="fp-how-link">↗ How to choose</a></>} defaultOpen>
            <div className="accordion__body-inner">
              <PresentationCards value={presentation} onChange={setPresentation} />
            </div>
          </Accordion>

          {/* Product title and media */}
          <Accordion title="Product title and media">
            <div className="accordion__body-inner ptm">

              <div className="ptm-field">
                <div className="ptm-field-head">
                  <label className="bf-label" style={{ margin: 0 }}>Title</label>
                  <button
                    type="button" className="ptm-ai-link"
                    disabled={!products.length}
                    onClick={generateTitleFromProducts}
                  >
                    <IconSparkle /> Generate with AI
                  </button>
                </div>
                <div className="ptm-title-input">
                  <input
                    value={bundleDisplayTitle} maxLength={255}
                    onChange={e => setBundleDisplayTitle(e.target.value)}
                    placeholder={title || 'e.g. Complete Skincare Set'}
                    className="bf-input"
                  />
                  <span className="ptm-title-count">{bundleDisplayTitle.length}/255</span>
                </div>
                <p className="bf-help">What shoppers see in the bundle widget. Leave blank to use "{title || 'the bundle name'}".</p>
              </div>

              <div className="ptm-field">
                <div className="ptm-field-head">
                  <label className="bf-label" style={{ margin: 0 }}>Description</label>
                  <button
                    type="button" className="ptm-ai-link"
                    disabled={!products.length}
                    onClick={generateDescriptionFromProducts}
                  >
                    <IconSparkle /> Generate with AI
                  </button>
                </div>
                <RichText
                  value={description}
                  onChange={setDescription}
                  placeholder="Describe the bundle for your customers…"
                />
              </div>

              <div className="ptm-field">
                <div className="ptm-media-head">
                  {checkedMedia.length > 0 ? (
                    <>
                      <label className="ptm-media-head__sel">
                        <input
                          type="checkbox" className="bf-checkbox"
                          checked={checkedMedia.length === mediaCandidates.length}
                          onChange={e => setCheckedMedia(e.target.checked ? mediaCandidates.map(c => c.key) : [])}
                        />
                        {checkedMedia.length} media selected
                      </label>
                      <button type="button" className="bf-btn--link bf-btn--link-blue" onClick={deleteCheckedMedia}>
                        Delete media
                      </button>
                    </>
                  ) : (
                    <>
                      <label className="bf-label" style={{ margin: 0 }}>Media</label>
                      {unusedProductMedia.length > 0 && (
                        <button
                          type="button"
                          className="bf-btn--link bf-btn--link-blue"
                          onClick={() => setSelectedMediaIds(prev => [...prev, ...unusedProductMedia.map(p => p.productId)])}
                        >
                          Add media from included products
                        </button>
                      )}
                    </>
                  )}
                </div>

                <input
                  ref={fileInputRef} type="file" accept="image/*" multiple
                  style={{ display: 'none' }} onChange={handleFilesSelected}
                />

                {mediaCandidates.length === 0 ? (
                  <button type="button" className="ptm-dropzone--empty" onClick={() => fileInputRef.current?.click()}>
                    <span className="bf-thumb-emoji">🖼️</span>
                    <p className="bf-help" style={{ margin: '6px 0 0' }}>
                      Add products to this bundle, or click to upload an image for it.
                    </p>
                  </button>
                ) : (() => {
                  const restCandidates = mediaCandidates.filter(c => c.key !== heroCandidate?.key);
                  const tile = (c, isHero) => {
                    const checked = checkedMedia.includes(c.key);
                    return (
                      <label
                        key={c.key}
                        className={`ptm-grid-item${isHero ? ' ptm-grid-item--lg' : ''}${checked ? ' ptm-grid-item--sel' : ''}`}
                        title={c.label}
                      >
                        <input
                          type="checkbox" className="ptm-grid-check"
                          checked={checked}
                          onChange={() => toggleMediaChecked(c.key)}
                        />
                        {c.url
                          ? <img src={c.url} alt={c.label} />
                          : <span className="bf-thumb-emoji">📦</span>}
                      </label>
                    );
                  };
                  // Two thumbnail rows sit alongside the hero. Once those slots are
                  // full, "Add Images" drops to its own row below rather than
                  // starting a 3rd row that would overhang the hero.
                  const thumbsFull = restCandidates.length >= thumbCols * 2;
                  const addBtn = (
                    <button type="button" className="ptm-grid-add" onClick={() => fileInputRef.current?.click()}>
                      <span className="ptm-grid-add__icon"><IconPlus /></span>
                      Add Images
                    </button>
                  );
                  return (
                    <div className="ptm-grid-wrap" ref={mediaWrapRef}>
                      <div className="ptm-grid">
                        {tile(heroCandidate, true)}
                        <div className="ptm-grid-thumbs">
                          {restCandidates.map(c => tile(c, false))}
                          {!thumbsFull && addBtn}
                        </div>
                      </div>
                      {thumbsFull && <div className="ptm-grid-add-row">{addBtn}</div>}
                    </div>
                  );
                })()}
              </div>

              <div className="ptm-note">
                This title, description and image only affect how the bundle looks in the storefront
                widget — they don't change the underlying products in your Shopify catalog.
              </div>
            </div>
          </Accordion>

          {/* Markets */}
          <Accordion title="Markets">
            <div className="accordion__body-inner">
              <p className="bf-help bf-help--mb12">Check your bundle setup in Markets. Contact support if you have questions.</p>
              <button className="bf-btn bf-btn--secondary" onClick={() => window.open('mailto:support@bundleboost.app', '_blank')}>
                Contact support
              </button>
            </div>
          </Accordion>

          {/* Show on included products page */}
          <Accordion title="Show on included products page">
            <div className="accordion__body-inner">
              <label className="bf-checkbox-label">
                <input type="checkbox" checked={showOnPage}
                  onChange={e => setShowOnPage(e.target.checked)} className="bf-checkbox" />
                <div>
                  <div className="bf-checkbox-title">Show the bundle widget on all included products pages</div>
                  <div className="bf-help bf-help--mt3">The widget will appear on each product's page that belongs to this bundle.</div>
                </div>
              </label>
            </div>
          </Accordion>

          {/* Advanced settings */}
          <Accordion title="Advanced settings" defaultOpen>
            <div className="accordion__body-inner adv-panels">

              <AdvPanel title="Variants">
                <div className="adv-panel__sub-title">Variant selector</div>
                <p className="bf-help bf-help--mb12">Select the type of variant selector shown to customers in the bundle.</p>
                <div className="adv-info-row">
                  <IconInfo />
                  <span className="adv-info-row__txt">Changes to the variant selector type will apply to all bundles in your store.</span>
                </div>
                <div className="applies-radios">
                  {[{ v: 'dropdown', l: 'Dropdown' }, { v: 'swatches', l: 'Swatches' }].map(opt => (
                    <label key={opt.v} className="applies-radio-lbl">
                      <input
                        type="radio" name="fx_variant_sel" value={opt.v}
                        checked={variantsAllowed && variantSelector === opt.v}
                        onChange={() => { setVariantSelector(opt.v); setVariantsAllowed(true); }}
                      />
                      {opt.l}
                    </label>
                  ))}
                </div>
              </AdvPanel>

              <AdvPanel title="Discount label">
                <div className="adv-prefix-input">
                  <span className="adv-prefix-input__px">Label:</span>
                  <input
                    value={discountLabelText}
                    onChange={e => setDiscountLabelText(e.target.value)}
                    placeholder="BUNDLE"
                    className="bf-input"
                  />
                </div>
              </AdvPanel>

              <AdvPanel title="Active dates">
                <div className="adv-dates-grid">
                  <div>
                    <label className="bf-label--sm">Start Date</label>
                    <div className="adv-date-wrap">
                      <span className="adv-date-wrap__icon">📅</span>
                      <input type="date" value={startDate}
                        onChange={e => setStartDate(e.target.value)}
                        className="bf-input adv-date-input" />
                    </div>
                  </div>
                  <div>
                    <label className="bf-label--sm">Start Time ({localTimeZone})</label>
                    <div className="adv-date-wrap">
                      <span className="adv-date-wrap__icon">🕐</span>
                      <input type="time" value={startTime}
                        onChange={e => setStartTime(e.target.value)}
                        className="bf-input adv-date-input" />
                    </div>
                  </div>
                </div>

                <label className="bf-checkbox-label adv-end-toggle">
                  <input type="checkbox" checked={hasEndTime}
                    onChange={e => setHasEndTime(e.target.checked)} className="bf-checkbox" />
                  <div>
                    <span className="bf-checkbox-title">Set end time</span>
                    <div className="bf-help bf-help--mt3">
                      By setting the end time the bundle will automatically be drafted after the end time.
                    </div>
                  </div>
                </label>

                {hasEndTime && (
                  <div className="adv-dates-grid adv-dates-grid--mt">
                    <div>
                      <label className="bf-label--sm">End Date</label>
                      <div className="adv-date-wrap">
                        <span className="adv-date-wrap__icon">📅</span>
                        <input type="date" value={endDate} min={startDate || undefined}
                          onChange={e => setEndDate(e.target.value)}
                          className="bf-input adv-date-input" />
                      </div>
                    </div>
                    <div>
                      <label className="bf-label--sm">End Time ({localTimeZone})</label>
                      <div className="adv-date-wrap">
                        <span className="adv-date-wrap__icon">🕐</span>
                        <input type="time" value={endTime}
                          onChange={e => setEndTime(e.target.value)}
                          className="bf-input adv-date-input" />
                      </div>
                    </div>
                  </div>
                )}
              </AdvPanel>

            </div>
          </Accordion>

          {/* Delete */}
          {isEditing && (
            <div className="bf-delete-wrap">
              {!confirmDelete ? (
                <Button variant="primary" tone="critical" onClick={() => setConfirmDelete(true)}>Delete bundle</Button>
              ) : (
                <div className="del-confirm">
                  <p className="del-confirm__txt">Are you sure you want to delete this bundle? This cannot be undone.</p>
                  <div className="del-confirm__btns">
                    <Button onClick={() => setConfirmDelete(false)} disabled={deleting}>Cancel</Button>
                    <Button variant="primary" tone="critical" onClick={handleDelete} loading={deleting}>Delete bundle</Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <Sidebar
          isActive={isActive} onActiveChange={setIsActive}
          bundleId={id} isEditing={isEditing} currency={currency}
          currentTitle={bundleDisplayTitle || title}
          currentDiscountType={fixedDiscType} currentDiscountValue={fixedDiscValue}
          bundleType="fixed" previewVars={previewVars} schedule={scheduleStatus}
          preview={
            <FixedBundlePreview
              products={products}
              currency={currency}
              discType={fixedDiscType}
              discValue={fixedDiscValue}
              name={bundleDisplayTitle || title}
              heroImageUrl={heroImageUrl}
              discountScope={discountScope}
              discountProductIds={discountProductIds}
              variantsAllowed={variantsAllowed}
              variantSelector={variantSelector}
            />
          }
        />
      </div>
    </PageShell>
  );

  // ── Mix & Match layout ───────────────────────────────────────────────────────
  if (bundleType === 'mix_match') return (
    <PageShell
      isEditing={isEditing} selTypeName={selType.name}
      pickerOpen={pickerOpen} products={sectionPickerIdx !== null ? (sections[sectionPickerIdx]?.products || []) : []}
      onAddProduct={p => sectionPickerIdx !== null && addProductToSection(sectionPickerIdx, p)}
      onClosePicker={() => { setPickerOpen(false); setSectionPickerIdx(null); }}
      onBack={() => setStep(1)}
      saving={saving} onSave={handleSubmit}
      error={error} onClearError={() => setError(null)} success={success}
      bundleId={id}
    >
      <AppEmbedBanner setup={setup} />
      <div className="bf-container bf-grid">
        <div>
          <SectionsCard
            sections={sections}
            onAdd={addSection}
            onUpdate={updateSection}
            onRemove={removeSection}
            onRemoveProduct={removeProductFromSection}
            onOpenPicker={i => { setSectionPickerIdx(i); setPickerOpen(true); }}
          />

          {/* Discount — a flat value, or the tiered table shared with volume. */}
          <div className="bf-card">
            <div className="bf-card__body">
              <div className="bf-card__title bf-card__title--mb">Discount</div>
              <div className="mm-disc-toggle">
                {[{ v: 'single', l: 'One flat discount' }, { v: 'tiered', l: 'Discount by quantity' }].map(opt => (
                  <button
                    key={opt.v} type="button"
                    className={`mm-disc-toggle__btn${discountMode === opt.v ? ' mm-disc-toggle__btn--on' : ''}`}
                    onClick={() => setDiscountMode(opt.v)}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>

              {discountMode === 'single' ? (
                <div className="fp-disc-row mm-disc-row">
                  <div className="fp-disc-field">
                    <label className="bf-label">Type</label>
                    <SelectWrap value={fixedDiscType} onChange={e => setFixedDiscType(e.target.value)}>
                      <option value="percentage">Percentage discount</option>
                      <option value="fixed">Fixed amount off</option>
                      <option value="none">No discount</option>
                    </SelectWrap>
                  </div>
                  {fixedDiscType !== 'none' && (
                    <div className="fp-disc-field">
                      <label className="bf-label">Value</label>
                      <div className="bf-input-sfx">
                        <input
                          type="number" value={fixedDiscValue} min={0}
                          onChange={e => setFixedDiscValue(Number(e.target.value))}
                          className="bf-input"
                        />
                        <span className="bf-input-sfx__text">
                          {fixedDiscType === 'percentage' ? '%' : currency}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mm-disc-row">
                  {discountTiers.map((tier, i) => (
                    <TierRow
                      key={i} tier={tier} index={i} currency={currency}
                      canRemove={discountTiers.length > 1}
                      isLast={i === discountTiers.length - 1}
                      defaultOpen={i === 0}
                      onChange={(f, v) => updateTier(i, f, v)}
                      onRemove={() => removeTier(i)}
                    />
                  ))}
                  <button className="opt-add-btn" onClick={addTier}>+ Add option</button>
                </div>
              )}
            </div>
          </div>

          {/* Details */}
          <div className="bf-card">
            <div className="bf-card__body">
              <div className="bf-card__title bf-card__title--mb">Internal details</div>
              <label className="bf-label">Name</label>
              <input
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Build-your-own skincare set"
                className="bf-input"
              />
              <p className="bf-help">Used only inside this app to help you find the bundle later.</p>
            </div>
          </div>

          <Accordion title={<>How items appear in the cart and at checkout <a href="#!" className="fp-how-link">↗ Which should I use?</a></>} defaultOpen>
            <div className="accordion__body-inner">
              <PresentationCards value={presentation} onChange={setPresentation} />
            </div>
          </Accordion>

          <div className="accordion-group">
            <Accordion title="Storefront title &amp; description">
              <div className="accordion__body-inner ptm">
                <div className="ptm-field">
                  <label className="bf-label">Title</label>
                  <div className="ptm-title-input">
                    <input
                      value={bundleDisplayTitle} maxLength={255}
                      onChange={e => setBundleDisplayTitle(e.target.value)}
                      placeholder={title || 'e.g. Build your own set'}
                      className="bf-input"
                    />
                    <span className="ptm-title-count">{bundleDisplayTitle.length}/255</span>
                  </div>
                </div>
                <div className="ptm-field">
                  <label className="bf-label">Description</label>
                  <RichText
                    value={description} onChange={setDescription}
                    placeholder="Describe the bundle for your customers…"
                  />
                </div>
              </div>
            </Accordion>

            <Accordion title={<>Sell in store with Point of Sale <span className="bf-badge-beta">Beta</span></>}>
              <div className="accordion__body-inner">
                <label className="bf-checkbox-label">
                  <input type="checkbox" checked={publishOnPos}
                    onChange={e => setPublishOnPos(e.target.checked)} className="bf-checkbox" />
                  <div>
                    <div className="bf-checkbox-title">Make this bundle available on POS</div>
                    <div className="bf-help bf-help--mt3">Lets staff add the bundle to in-store orders.</div>
                  </div>
                </label>
              </div>
            </Accordion>

            <Accordion title="Markets">
              <div className="accordion__body-inner">
                <p className="bf-help bf-help--mb12">Selling in more than one market? Get in touch and we\u2019ll check the setup with you.</p>
                <button className="bf-btn bf-btn--secondary" onClick={() => window.open('mailto:support@bundleboost.app', '_blank')}>
                  Contact support
                </button>
              </div>
            </Accordion>

            <Accordion title="Where the widget appears">
              <div className="accordion__body-inner">
                <label className="bf-checkbox-label">
                  <input type="checkbox" checked={showOnPage}
                    onChange={e => setShowOnPage(e.target.checked)} className="bf-checkbox" />
                  <div>
                    <div className="bf-checkbox-title">Show on every product in this bundle</div>
                    <div className="bf-help bf-help--mt3">Otherwise it only appears on the products you pick.</div>
                  </div>
                </label>
              </div>
            </Accordion>
          </div>

          <Accordion title="More options">
            <div className="accordion__body-inner adv-panels">
              <AdvPanel title="Variant picker">
                <div className="adv-panel__sub-title">How shoppers choose a variant</div>
                <p className="bf-help bf-help--mb12">Pick the control shoppers use when a product has more than one option.</p>
                <div className="adv-info-row">
                  <IconInfo />
                  <span className="adv-info-row__txt">This choice applies to every bundle in your store, not just this one.</span>
                </div>
                <div className="applies-radios">
                  {[{ v: 'dropdown', l: 'Dropdown' }, { v: 'swatches', l: 'Swatches' }].map(opt => (
                    <label key={opt.v} className="applies-radio-lbl">
                      <input
                        type="radio" name="mm_variant_sel" value={opt.v}
                        checked={variantsAllowed && variantSelector === opt.v}
                        onChange={() => { setVariantSelector(opt.v); setVariantsAllowed(true); }}
                      />
                      {opt.l}
                    </label>
                  ))}
                </div>
              </AdvPanel>

              <AdvPanel title="Price display">
                <label className="bf-checkbox-label">
                  <input type="checkbox" checked={showPricePerItem}
                    onChange={e => setShowPricePerItem(e.target.checked)} className="bf-checkbox" />
                  <span className="bf-checkbox-title">Show each item\u2019s own price</span>
                </label>
                <label className="bf-checkbox-label" style={{ marginTop: 8 }}>
                  <input type="checkbox" checked={hideCompareAt}
                    onChange={e => setHideCompareAt(e.target.checked)} className="bf-checkbox" />
                  <span className="bf-checkbox-title">Hide the struck-through original price</span>
                </label>
              </AdvPanel>

              <AdvPanel title="Badge text">
                <div className="adv-prefix-input">
                  <span className="adv-prefix-input__px">Label:</span>
                  <input
                    value={discountLabelText}
                    onChange={e => setDiscountLabelText(e.target.value)}
                    placeholder="BUNDLE" className="bf-input"
                  />
                </div>
              </AdvPanel>

              <AdvPanel title="Schedule">
                <div className="adv-dates-grid">
                  <div>
                    <label className="bf-label--sm">Start Date</label>
                    <div className="adv-date-wrap">
                      <span className="adv-date-wrap__icon">📅</span>
                      <input type="date" value={startDate}
                        onChange={e => setStartDate(e.target.value)}
                        className="bf-input adv-date-input" />
                    </div>
                  </div>
                  <div>
                    <label className="bf-label--sm">Start Time ({localTimeZone})</label>
                    <div className="adv-date-wrap">
                      <span className="adv-date-wrap__icon">🕐</span>
                      <input type="time" value={startTime}
                        onChange={e => setStartTime(e.target.value)}
                        className="bf-input adv-date-input" />
                    </div>
                  </div>
                </div>
                <label className="bf-checkbox-label adv-end-toggle">
                  <input type="checkbox" checked={hasEndTime}
                    onChange={e => setHasEndTime(e.target.checked)} className="bf-checkbox" />
                  <div>
                    <span className="bf-checkbox-title">Finish on a set date</span>
                    <div className="bf-help bf-help--mt3">
                      Once this passes the bundle stops showing and moves back to draft.
                    </div>
                  </div>
                </label>
                {hasEndTime && (
                  <div className="adv-dates-grid adv-dates-grid--mt">
                    <div>
                      <label className="bf-label--sm">End Date</label>
                      <div className="adv-date-wrap">
                        <span className="adv-date-wrap__icon">📅</span>
                        <input type="date" value={endDate} min={startDate || undefined}
                          onChange={e => setEndDate(e.target.value)}
                          className="bf-input adv-date-input" />
                      </div>
                    </div>
                    <div>
                      <label className="bf-label--sm">End Time ({localTimeZone})</label>
                      <div className="adv-date-wrap">
                        <span className="adv-date-wrap__icon">🕐</span>
                        <input type="time" value={endTime}
                          onChange={e => setEndTime(e.target.value)}
                          className="bf-input adv-date-input" />
                      </div>
                    </div>
                  </div>
                )}
              </AdvPanel>
            </div>
          </Accordion>

          {/* Delete */}
          {isEditing && (
            <div className="bf-delete-wrap">
              {!confirmDelete ? (
                <Button variant="primary" tone="critical" onClick={() => setConfirmDelete(true)}>Delete bundle</Button>
              ) : (
                <div className="del-confirm">
                  <p className="del-confirm__txt">Are you sure you want to delete this bundle? This cannot be undone.</p>
                  <div className="del-confirm__btns">
                    <Button onClick={() => setConfirmDelete(false)} disabled={deleting}>Cancel</Button>
                    <Button variant="primary" tone="critical" onClick={handleDelete} loading={deleting}>Delete bundle</Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <Sidebar
          isActive={isActive} onActiveChange={setIsActive}
          bundleId={id} isEditing={isEditing} currency={currency}
          currentTitle={bundleDisplayTitle || title}
          currentDiscountType={fixedDiscType} currentDiscountValue={fixedDiscValue}
          bundleType="mix_match" previewVars={previewVars} schedule={scheduleStatus}
          preview={
            <MixMatchPreview
              sections={sections}
              discountMode={discountMode}
              discType={fixedDiscType}
              discValue={fixedDiscValue}
              tiers={discountTiers}
              currency={currency}
              name={bundleDisplayTitle || title}
            />
          }
        />
      </div>
    </PageShell>
  );

  // ── Volume / Mix & Match / FBT layout ────────────────────────────────────────
  return (
    <PageShell
      isEditing={isEditing} selTypeName={selType.name}
      pickerOpen={pickerOpen} products={products}
      onAddProduct={addProduct} onClosePicker={() => setPickerOpen(false)}
      onBack={() => setStep(1)}
      saving={saving} onSave={handleSubmit}
      error={error} onClearError={() => setError(null)} success={success}
      bundleId={id}
    >
      <div className="bf-container bf-grid">

        {/* ── Left column ── */}
        <div>

          {/* Applies to */}
          <div className="bf-card">
            <div className="bf-card__body">
              <div className="bf-card__title bf-card__title--mb">Applies to</div>
              <p className="bf-help bf-help--mb12">
                Select a specific product, a group of products, or all products to apply the volume discount.
              </p>
              <div className="applies-radios">
                {[
                  { v: 'all',      l: 'All products' },
                  { v: 'group',    l: 'Group of products' },
                  { v: 'specific', l: 'Specific product' },
                ].map(opt => (
                  <label key={opt.v} className="applies-radio-lbl">
                    <input
                      type="radio" name="applies_to" value={opt.v}
                      checked={appliesToType === opt.v}
                      onChange={() => setAppliesToType(opt.v)}
                    />
                    {opt.l}
                  </label>
                ))}
              </div>

              {/* "All products" is enforced with a shop-wide Shopify discount code,
                  which the storefront applies automatically. Because that code is
                  visible to anyone who inspects the page, say so plainly rather
                  than leaving the merchant to discover it. */}
              {appliesToType === 'all' && (
                <div className="adv-info-row adv-info-row--warn">
                  <IconInfo />
                  <span className="adv-info-row__txt">
                    This creates a store-wide discount code that applies to any products once the
                    quantity is reached. The code is visible on your storefront, so it can be used
                    outside this bundle. Choose <strong>Specific product</strong> or{' '}
                    <strong>Group of products</strong> to limit the discount to those items only.
                  </span>
                </div>
              )}

              {appliesToType !== 'all' && (
                <>
                  {products.length === 0 && (
                    <div className="adv-info-row adv-info-row--warn">
                      <IconInfo />
                      <span className="adv-info-row__txt">
                        Select at least one product — without it this bundle won't appear on any
                        product page and no discount will be created.
                      </span>
                    </div>
                  )}
                  {products.length > 0 && (
                    <div className="bf-product-list bf-product-list--mt">
                      {products.map(p => (
                        <div key={p.productId} className="bf-product-row bf-product-row--sm">
                          <ProductThumb image={p.image} size="sm" />
                          <div className="bf-product-info">
                            <div className="bf-product-title">{p.title}</div>
                          </div>
                          <button className="bf-btn--icon" onClick={() => removeProduct(p.productId)}><IconClose /></button>
                        </div>
                      ))}
                    </div>
                  )}
                  <button className="bf-btn bf-btn--secondary bf-btn--full applies-picker-btn" onClick={openProductPicker}>
                    <IconPlus /> {products.length ? 'Add more products' : 'Select products'}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Discount options */}
          <div className="bf-card">
            <div className="bf-card__body">
              <div className="bf-card__title bf-card__title--mb">Discount options</div>
              {discountTiers.map((tier, i) => (
                <TierRow
                  key={i}
                  tier={tier}
                  index={i}
                  currency={currency}
                  canRemove={discountTiers.length > 1}
                  isLast={i === discountTiers.length - 1}
                  defaultOpen={i === 0}
                  onChange={(f, v) => updateTier(i, f, v)}
                  onRemove={() => removeTier(i)}
                />
              ))}
              <button className="opt-add-btn" onClick={addTier}>+ Add option</button>
            </div>
          </div>

          {/* Details / POS / Markets stay separate collapsibles, but sit flush
              inside one group so they read as a single card rather than three
              detached ones. */}
          <div className="accordion-group">
            <Accordion title="Details">
              <div className="accordion__body-inner">
                <div className="bf-form-row">
                  <label className="bf-label">Title</label>
                  <div className="bf-input-counted">
                    <input
                      value={bundleDisplayTitle} maxLength={255}
                      onChange={e => setBundleDisplayTitle(e.target.value)}
                      placeholder="e.g. Buy more, Save more"
                      className="bf-input"
                    />
                    <span className="bf-input-count">{bundleDisplayTitle.length}/255</span>
                  </div>
                </div>
                <div className="bf-form-row">
                  <label className="bf-label">Name</label>
                  <input
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder={`e.g. ${selType.name} — Summer 2025`}
                    className="bf-input"
                  />
                  <p className="bf-help">This name is only visible to you. It helps you identify the bundle.</p>
                </div>
              </div>
            </Accordion>

            <Accordion title={<>Publish on POS (Physical store) <span className="bf-badge-beta">Beta</span></>}>
              <div className="accordion__body-inner">
                <label className="bf-checkbox-label">
                  <input
                    type="checkbox" checked={publishOnPos}
                    onChange={e => setPublishOnPos(e.target.checked)}
                    className="bf-checkbox"
                  />
                  <div>
                    <div className="bf-checkbox-title">Show bundle on Point of Sale</div>
                    <div className="bf-help bf-help--mt3">Enable this bundle for in-store POS purchases.</div>
                  </div>
                </label>
              </div>
            </Accordion>

            <Accordion title="Markets">
              <div className="accordion__body-inner">
                <p className="bf-help bf-help--mb12">
                  Check your bundle setup in Markets. Contact support if you have questions.
                </p>
                <button
                  className="bf-btn bf-btn--secondary"
                  onClick={() => window.open('mailto:support@bundleboost.app', '_blank')}
                >
                  Contact support
                </button>
              </div>
            </Accordion>
          </div>

          {/* Advanced settings */}
          <Accordion title="Advanced settings" defaultOpen>
            <div className="accordion__body-inner">

              {/* Variants */}
              <div className="adv-section">
                <div className="adv-section__title">Variants</div>
                <label className="bf-checkbox-label">
                  <input
                    type="checkbox" checked={variantsAllowed}
                    onChange={e => setVariantsAllowed(e.target.checked)}
                    className="bf-checkbox"
                  />
                  <span className="bf-checkbox-title">Let customers choose different variants for each item</span>
                </label>

                {variantsAllowed && (
                  <div className="adv-subsection">
                    <div className="adv-section__title">Variant selector</div>
                    <p className="bf-help bf-help--mb12">Select the type of variant selector shown to customers in the bundle.</p>
                    <div className="adv-info-row">
                      <IconInfo />
                      <span className="adv-info-row__txt">Changes to the variant selector type will apply to all bundles in your store.</span>
                    </div>
                    {[{ v: 'dropdown', l: 'Dropdown' }, { v: 'swatches', l: 'Swatches' }].map(opt => (
                      <label key={opt.v} className="applies-radio-lbl">
                        <input
                          type="radio" name="variant_sel" value={opt.v}
                          checked={variantSelector === opt.v}
                          onChange={() => setVariantSelector(opt.v)}
                        />
                        {opt.l}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Discount label */}
              <div className="adv-section">
                <div className="adv-section__title adv-section__title--row">
                  Discount label <IconHelpCircle />
                </div>
                <input
                  value={discountLabelText}
                  onChange={e => setDiscountLabelText(e.target.value)}
                  placeholder="Label: BUNDLE"
                  className="bf-input"
                />
              </div>

              {/* Pricing */}
              <div className="adv-section">
                <div className="adv-section__title adv-section__title--row">
                  Pricing <IconHelpCircle />
                </div>
                <label className="bf-checkbox-label">
                  <input type="checkbox" checked={showPricePerItem}
                    onChange={e => setShowPricePerItem(e.target.checked)} className="bf-checkbox" />
                  <span className="bf-checkbox-title">Show prices per item</span>
                </label>
                <label className="bf-checkbox-label" style={{ marginTop: 8 }}>
                  <input type="checkbox" checked={hideCompareAt}
                    onChange={e => setHideCompareAt(e.target.checked)} className="bf-checkbox" />
                  <span className="bf-checkbox-title">Hide option's compare-at price</span>
                </label>
              </div>

              {/* Active dates */}
              <div className="adv-section">
                <div className="adv-section__title adv-section__title--row">
                  Active dates <IconHelpCircle />
                </div>
                <div className="adv-dates-grid">
                  <div>
                    <label className="bf-label--sm">Start Date</label>
                    <div className="adv-date-wrap">
                      <span className="adv-date-wrap__icon">📅</span>
                      <input type="date" value={startDate}
                        onChange={e => setStartDate(e.target.value)}
                        className="bf-input bf-input--sm adv-date-input" />
                    </div>
                  </div>
                  <div>
                    <label className="bf-label--sm">Start Time</label>
                    <div className="adv-date-wrap">
                      <span className="adv-date-wrap__icon">⏰</span>
                      <input type="time" value={startTime}
                        onChange={e => setStartTime(e.target.value)}
                        className="bf-input bf-input--sm adv-date-input" />
                    </div>
                  </div>
                </div>
                <label className="bf-checkbox-label" style={{ marginTop: 10 }}>
                  <input type="checkbox" checked={hasEndTime}
                    onChange={e => setHasEndTime(e.target.checked)} className="bf-checkbox" />
                  <div>
                    <span className="bf-checkbox-title">Set end time</span>
                    <div className="bf-help bf-help--mt3">The bundle will automatically be drafted after the end time.</div>
                  </div>
                </label>

                {hasEndTime && (
                  <div className="adv-dates-grid" style={{ marginTop: 10 }}>
                    <div>
                      <label className="bf-label--sm">End Date</label>
                      <div className="adv-date-wrap">
                        <span className="adv-date-wrap__icon">📅</span>
                        <input type="date" value={endDate}
                          onChange={e => setEndDate(e.target.value)}
                          className="bf-input bf-input--sm adv-date-input" />
                      </div>
                    </div>
                    <div>
                      <label className="bf-label--sm">End Time</label>
                      <div className="adv-date-wrap">
                        <span className="adv-date-wrap__icon">⏰</span>
                        <input type="time" value={endTime}
                          onChange={e => setEndTime(e.target.value)}
                          className="bf-input bf-input--sm adv-date-input" />
                      </div>
                    </div>
                  </div>
                )}
              </div>

            </div>
          </Accordion>

          {/* Delete */}
          {isEditing && (
            <div className="bf-delete-wrap">
              {!confirmDelete ? (
                <Button variant="primary" tone="critical" onClick={() => setConfirmDelete(true)}>Delete bundle</Button>
              ) : (
                <div className="del-confirm">
                  <p className="del-confirm__txt">Are you sure you want to delete this bundle? This cannot be undone.</p>
                  <div className="del-confirm__btns">
                    <Button onClick={() => setConfirmDelete(false)} disabled={deleting}>Cancel</Button>
                    <Button variant="primary" tone="critical" onClick={handleDelete} loading={deleting}>Delete bundle</Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <Sidebar
          isActive={isActive} onActiveChange={setIsActive}
          bundleId={id} isEditing={isEditing} currency={currency}
          currentTitle={bundleDisplayTitle || title}
          currentDiscountType={discountTiers[0]?.discountType} currentDiscountValue={discountTiers[0]?.discountValue}
          bundleType={bundleType} previewVars={previewVars} schedule={scheduleStatus}
          preview={
            discountTiers.length > 0 ? (
              <BundlePreview
                tiers={discountTiers}
                currency={currency}
                products={products}
                name={bundleDisplayTitle || title}
                discountLabel={discountLabelText}
                showPricePerItem={showPricePerItem}
                hideCompareAtPrice={hideCompareAt}
                variantsAllowed={variantsAllowed}
                variantSelector={variantSelector}
              />
            ) : (
              <div className="sidebar-preview__empty">
                <div className="sidebar-preview__empty-icon"><IconBox /></div>
                <p className="sidebar-preview__empty-txt">Add products to see the bundle preview</p>
              </div>
            )
          }
        />
      </div>
    </PageShell>
  );
}
