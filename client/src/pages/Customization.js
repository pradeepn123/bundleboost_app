import { useState, useEffect, useCallback } from 'react';
import API from '../api/shopifyClient';
import './Customization.css';

const DEFAULT = {
  bgType: 'transparent', bgColor: '#FFFFFF',
  borderColor: '#CBCBCB', borderWidth: 1, borderRadius: 8,
  buttonBgColor: '#262626', buttonTextColor: '#FFFFFF',
  textColor: '#191919', fontFamily: '', fontSize: 14,
  variantBgColor: '#fafafa', variantBorderColor: '#EBEBEB',
  badgeEnabled: false, badgeBgColor: '#008060', badgeTextColor: '#FFFFFF',
  customCss: '', customJs: '',
};

const BW_MAP = [0, 1, 2, 3, 4];

const BUNDLE_TYPES = [
  { value: 'fixed',     label: 'Fixed bundle' },
  { value: 'volume',    label: 'Volume discounts' },
  { value: 'bogo',      label: 'Buy X Get Y' },
  { value: 'mix_match', label: 'Mix & Match' },
];

const DISPLAY_OPTS  = [{ value: 'product', label: 'Product page' }];
const DISCOUNT_OPTS = [{ value: 'all', label: 'All items' }, { value: 'cheapest', label: 'Cheapest item' }, { value: 'expensive', label: 'Most expensive' }];

// ── Shared helpers ────────────────────────────────────────────────────────────
const imgSvg = (
  <svg viewBox="0 0 48 48" fill="none"><rect width="48" height="48" rx="5" fill="#f1f1f1"/>
    <path d="M14 34l7-9 5 6 4-5 6 8H14z" fill="#d4d4d4"/>
    <circle cx="32" cy="18" r="4" fill="#d4d4d4"/>
  </svg>
);

// ── Small UI atoms ────────────────────────────────────────────────────────────
function ColorRow({ label, value, onChange }) {
  return (
    <div className="cu-color-row">
      <label className="cu-color-label">
        <input type="color" value={value} onChange={e => onChange(e.target.value)} className="cu-color-swatch" />
        <span className="cu-color-hex">{value.toUpperCase()}</span>
      </label>
      {label && <span className="cu-color-name">{label}</span>}
    </div>
  );
}

function SliderRow({ label, min, max, value, onChange, leftLabel, rightLabel }) {
  return (
    <div className="cu-slider-row">
      {label && <div className="cu-slider-label">{label}</div>}
      <div className="cu-slider-wrap">
        {leftLabel  && <span className="cu-slider-edge">{leftLabel}</span>}
        <input type="range" min={min} max={max} value={value}
          onChange={e => onChange(Number(e.target.value))} className="cu-slider" />
        {rightLabel && <span className="cu-slider-edge">{rightLabel}</span>}
      </div>
    </div>
  );
}

function ToggleRow({ options, value, onChange }) {
  return (
    <div className="cu-toggle">
      {options.map(o => (
        <button key={o.value}
          className={`cu-toggle__btn${value === o.value ? ' cu-toggle__btn--on' : ''}`}
          onClick={() => onChange(o.value)}>{o.label}
        </button>
      ))}
    </div>
  );
}

function AccSection({ title, children, open: initOpen = true }) {
  const [open, setOpen] = useState(initOpen);
  return (
    <div className="cu-acc">
      <button className="cu-acc__hd" onClick={() => setOpen(o => !o)}>
        <span className="cu-acc__title">{title}</span>
        <span className={`cu-acc__chevron${open ? ' cu-acc__chevron--open' : ''}`}>›</span>
      </button>
      {open && <div className="cu-acc__body">{children}</div>}
    </div>
  );
}

// ── Dropdown chip (for preview topbar) ───────────────────────────────────────
function ChipSelect({ label, options, value, onChange }) {
  return (
    <label className="cu-chip-wrap">
      <span className="cu-chip-label">{label}:</span>
      <select className="cu-chip-select" value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <span className="cu-chip-arrow">⌄</span>
    </label>
  );
}

// ── Preview widgets ───────────────────────────────────────────────────────────
function useWidgetStyles(s) {
  const bw = BW_MAP[Math.round(s.borderWidth)] ?? 1;
  const br = s.borderRadius ?? 8;
  const font = s.fontFamily || 'inherit';
  const fs   = s.fontSize ?? 14;
  return {
    cardStyle: {
      background:   s.bgType === 'colored' ? s.bgColor : '#fff',
      border:       `${bw}px solid ${s.borderColor}`,
      borderRadius: `${br}px`,
      color:        s.textColor,
      fontFamily:   font,
      fontSize:     `${fs}px`,
    },
    btnStyle: {
      background:   s.buttonBgColor,
      color:        s.buttonTextColor,
      borderRadius: `${Math.min(br, 10)}px`,
      fontFamily:   font,
      fontSize:     `${fs}px`,
    },
    selectStyle: {
      background:   s.variantBgColor,
      border:       `1px solid ${s.variantBorderColor}`,
      borderRadius: `${Math.min(br, 6)}px`,
      color:        s.textColor,
      fontFamily:   font,
      fontSize:     `${Math.max(fs - 2, 11)}px`,
    },
    br, font, fs,
  };
}

function Badge({ s }) {
  if (!s.badgeEnabled) return null;
  return (
    <span className="cu-widget__badge" style={{ background: s.badgeBgColor, color: s.badgeTextColor }}>
      Save 10%
    </span>
  );
}

// Fixed Bundle
function FixedWidget({ s }) {
  const { cardStyle, btnStyle, selectStyle } = useWidgetStyles(s);
  return (
    <div className="cu-widget" style={cardStyle}>
      <div className="cu-widget__title" style={{ color: s.textColor }}>
        Fixed bundle <Badge s={s} />
      </div>
      {['Product #1', 'Product #2'].map((name, i) => (
        <div className="cu-widget__item" key={i}>
          <div className="cu-widget__img">{imgSvg}</div>
          <div className="cu-widget__info">
            <div className="cu-widget__pname">{name}</div>
            <div className="cu-widget__price">$10.00</div>
          </div>
          <select className="cu-widget__select" style={selectStyle}>
            <option>Size / Color</option>
            <option>S / Red</option>
          </select>
        </div>
      ))}
      <div className="cu-widget__divider" style={{ borderColor: s.borderColor }} />
      <div className="cu-widget__total" style={{ color: s.textColor }}>
        <span>Total</span>
        <span><s style={{ color: '#8c9196', marginRight: 6 }}>$20.00</s><strong>$18.00</strong></span>
      </div>
      <button className="cu-widget__btn" style={btnStyle}>Add bundle to cart | Save 10%</button>
      {s.customCss && <style>{s.customCss}</style>}
    </div>
  );
}

// Volume Discounts
function VolumeWidget({ s }) {
  const { cardStyle, btnStyle } = useWidgetStyles(s);
  const [sel, setSel] = useState(1);
  const tiers = [
    { qty: 2, pct: 10, label: 'Buy 2',  price: '$18.00' },
    { qty: 3, pct: 15, label: 'Buy 3',  price: '$25.50' },
    { qty: 4, pct: 20, label: 'Buy 4+', price: '$32.00' },
  ];
  return (
    <div className="cu-widget" style={cardStyle}>
      <div className="cu-widget__title" style={{ color: s.textColor }}>
        Volume discounts <Badge s={s} />
      </div>
      {tiers.map((t, i) => (
        <div key={i}
          className={`cu-vol-tier${sel === i ? ' cu-vol-tier--sel' : ''}`}
          style={sel === i ? { borderColor: s.buttonBgColor, background: s.bgType === 'colored' ? s.bgColor : '#fff' } : {}}
          onClick={() => setSel(i)}>
          <div className="cu-vol-tier__radio"
            style={sel === i ? { borderColor: s.buttonBgColor } : {}}>
            {sel === i && <div className="cu-vol-tier__dot" style={{ background: s.buttonBgColor }} />}
          </div>
          <div className="cu-vol-tier__info">
            <span className="cu-vol-tier__label" style={{ color: s.textColor }}>{t.label}</span>
            <span className="cu-vol-tier__badge"
              style={{ background: s.badgeEnabled ? s.badgeBgColor : '#f0fdf4', color: s.badgeEnabled ? s.badgeTextColor : '#166534' }}>
              Save {t.pct}%
            </span>
          </div>
          <span className="cu-vol-tier__price" style={{ color: s.textColor }}>{t.price}</span>
        </div>
      ))}
      <button className="cu-widget__btn" style={{ ...btnStyle, marginTop: 14 }}>
        Add {tiers[sel].qty} to cart
      </button>
      {s.customCss && <style>{s.customCss}</style>}
    </div>
  );
}

// Buy X Get Y
function BogoWidget({ s }) {
  const { cardStyle, btnStyle } = useWidgetStyles(s);
  return (
    <div className="cu-widget" style={cardStyle}>
      <div className="cu-widget__title" style={{ color: s.textColor }}>
        Buy X Get Y <Badge s={s} />
      </div>
      <div className="cu-bogo-row">
        <div className="cu-bogo-product">
          <div className="cu-widget__img">{imgSvg}</div>
          <div className="cu-widget__pname" style={{ color: s.textColor }}>Product #1</div>
          <div className="cu-widget__price">$20.00</div>
        </div>
        <div className="cu-bogo-plus" style={{ color: s.textColor }}>+</div>
        <div className="cu-bogo-product">
          <div className="cu-widget__img" style={{ position: 'relative' }}>
            {imgSvg}
            <span className="cu-bogo-free" style={{ background: s.buttonBgColor, color: s.buttonTextColor }}>FREE</span>
          </div>
          <div className="cu-widget__pname" style={{ color: s.textColor }}>Product #2</div>
          <div className="cu-widget__price"><s style={{ color: '#8c9196' }}>$10.00</s> $0.00</div>
        </div>
      </div>
      <div className="cu-widget__divider" style={{ borderColor: s.borderColor }} />
      <button className="cu-widget__btn" style={btnStyle}>Add to cart — Get 1 FREE</button>
      {s.customCss && <style>{s.customCss}</style>}
    </div>
  );
}

// Mix & Match
function MixWidget({ s }) {
  const { cardStyle, btnStyle } = useWidgetStyles(s);
  const [checked, setChecked] = useState([0, 1]);
  const products = ['Product #1', 'Product #2', 'Product #3', 'Product #4'];
  const toggle = (i) => setChecked(prev =>
    prev.includes(i) ? prev.filter(x => x !== i) : [...prev, i]
  );
  return (
    <div className="cu-widget" style={cardStyle}>
      <div className="cu-widget__title" style={{ color: s.textColor }}>
        Mix &amp; Match <Badge s={s} />
        <span className="cu-mix-hint" style={{ color: s.textColor }}>Pick any 2 — Save 15%</span>
      </div>
      <div className="cu-mix-grid">
        {products.map((name, i) => (
          <div key={i}
            className={`cu-mix-item${checked.includes(i) ? ' cu-mix-item--sel' : ''}`}
            style={checked.includes(i) ? { borderColor: s.buttonBgColor } : {}}
            onClick={() => toggle(i)}>
            <div className="cu-widget__img">{imgSvg}</div>
            <div className="cu-mix-item__name" style={{ color: s.textColor }}>{name}</div>
            <div className="cu-mix-item__price" style={{ color: s.textColor }}>$10.00</div>
            {checked.includes(i) && (
              <div className="cu-mix-item__check" style={{ background: s.buttonBgColor, color: s.buttonTextColor }}>✓</div>
            )}
          </div>
        ))}
      </div>
      <div className="cu-widget__divider" style={{ borderColor: s.borderColor }} />
      <div className="cu-widget__total" style={{ color: s.textColor }}>
        <span>{checked.length} of 2 selected</span>
        <span><s style={{ color: '#8c9196', marginRight: 6 }}>${(checked.length * 10).toFixed(2)}</s>
          <strong>${(checked.length * 8.50).toFixed(2)}</strong></span>
      </div>
      <button className="cu-widget__btn" style={btnStyle}>Add {checked.length} items to cart</button>
      {s.customCss && <style>{s.customCss}</style>}
    </div>
  );
}

function PreviewWidget({ type, s }) {
  if (type === 'volume') return <VolumeWidget s={s} />;
  if (type === 'bogo')   return <BogoWidget   s={s} />;
  if (type === 'mix_match') return <MixWidget s={s} />;
  return <FixedWidget s={s} />;
}

// ── Main page ─────────────────────────────────────────────────────────────────
const initialType = (() => {
  const fromUrl = new URLSearchParams(window.location.search).get('type');
  return BUNDLE_TYPES.some(t => t.value === fromUrl) ? fromUrl : 'fixed';
})();

export default function Customization() {
  const [allSettings, setAllSettings] = useState({});
  const [loading,     setLoading]     = useState(true);
  const [saving,      setSaving]      = useState(false);
  const [saved,       setSaved]       = useState(false);
  const [previewType, setPreviewType] = useState(initialType);
  const [previewDisc, setPreviewDisc] = useState('all');

  const settings = allSettings[previewType] || DEFAULT;

  useEffect(() => {
    API.get('/api/shop/customization')
      .then(r => setAllSettings(r.data.customization || {}))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const set = useCallback((key, val) =>
    setAllSettings(prev => ({
      ...prev,
      [previewType]: { ...(prev[previewType] || DEFAULT), [key]: val },
    })), [previewType]);

  const save = async () => {
    setSaving(true);
    try {
      await API.put('/api/shop/customization', { type: previewType, ...settings });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) { console.error(e); }
    finally { setSaving(false); }
  };

  if (loading) return (
    <div className="cu-page cu-page--loading"><div className="cu-spinner" /></div>
  );

  return (
    <div className="cu-page">

      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <div className="cu-topbar">
        <div className="cu-topbar__left">
          <h1 className="cu-topbar__title">Customization</h1>
          <span className="cu-topbar__sub">
            Editing the <strong>{BUNDLE_TYPES.find(t => t.value === previewType)?.label}</strong> widget style — change the "Type" selector below to edit another bundle type.
          </span>
        </div>
        <button
          className={`cu-save-btn${saving ? ' cu-save-btn--loading' : ''}${saved ? ' cu-save-btn--saved' : ''}`}
          onClick={save} disabled={saving}>
          {saved ? '✓ Saved' : saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>

      <div className="cu-body">

        {/* ── Left panel ───────────────────────────────────────────────── */}
        <div className="cu-panel">

          <AccSection title="Background">
            <ToggleRow
              options={[{ label: 'Transparent', value: 'transparent' }, { label: 'Colored', value: 'colored' }]}
              value={settings.bgType} onChange={v => set('bgType', v)}
            />
            {settings.bgType === 'colored' && (
              <div className="cu-field">
                <div className="cu-field-label">Color</div>
                <ColorRow value={settings.bgColor} onChange={v => set('bgColor', v)} />
              </div>
            )}
          </AccSection>

          <AccSection title="Border">
            <div className="cu-field">
              <div className="cu-field-label">Color</div>
              <ColorRow value={settings.borderColor} onChange={v => set('borderColor', v)} />
            </div>
            <SliderRow label="Width" min={0} max={4} value={settings.borderWidth}
              onChange={v => set('borderWidth', v)} leftLabel="Thin" rightLabel="Thick" />
            <SliderRow label="Corner style" min={0} max={20} value={settings.borderRadius}
              onChange={v => set('borderRadius', v)} leftLabel="Sharp" rightLabel="Rounded" />
          </AccSection>

          <AccSection title="Button">
            <div className="cu-field">
              <div className="cu-field-label">Background color</div>
              <ColorRow value={settings.buttonBgColor} onChange={v => set('buttonBgColor', v)} />
            </div>
            <div className="cu-field">
              <div className="cu-field-label">Text color</div>
              <ColorRow value={settings.buttonTextColor} onChange={v => set('buttonTextColor', v)} />
            </div>
          </AccSection>

          <AccSection title="Text">
            <div className="cu-field">
              <div className="cu-field-label">Color</div>
              <ColorRow value={settings.textColor} onChange={v => set('textColor', v)} />
            </div>
            <div className="cu-field">
              <div className="cu-field-label">Font</div>
              <input className="cu-input" placeholder="Leave blank to use your theme font"
                value={settings.fontFamily} onChange={e => set('fontFamily', e.target.value)} />
            </div>
            <SliderRow label="Size" min={11} max={18} value={settings.fontSize}
              onChange={v => set('fontSize', v)} leftLabel="Small" rightLabel="Large" />
          </AccSection>

          {/* ── Merged additional card ──────────────────────────────────── */}
          <AccSection title="Additional customization" open={false}>

            <div className="cu-add-card">
              <div className="cu-add-card__title">Variant &amp; quantity selector</div>
              <div className="cu-field">
                <div className="cu-field-label">Background color</div>
                <ColorRow value={settings.variantBgColor} onChange={v => set('variantBgColor', v)} />
              </div>
              <div className="cu-field">
                <div className="cu-field-label">Border color</div>
                <ColorRow value={settings.variantBorderColor} onChange={v => set('variantBorderColor', v)} />
              </div>
            </div>

            <div className="cu-add-card">
              <div className="cu-add-card__title">Badge</div>
              <label className="cu-checkbox-row">
                <input type="checkbox" checked={settings.badgeEnabled}
                  onChange={e => set('badgeEnabled', e.target.checked)} className="cu-checkbox" />
                <span>Show discount badge on widget</span>
              </label>
              {settings.badgeEnabled && (
                <>
                  <div className="cu-field">
                    <div className="cu-field-label">Badge background</div>
                    <ColorRow value={settings.badgeBgColor} onChange={v => set('badgeBgColor', v)} />
                  </div>
                  <div className="cu-field">
                    <div className="cu-field-label">Badge text color</div>
                    <ColorRow value={settings.badgeTextColor} onChange={v => set('badgeTextColor', v)} />
                  </div>
                </>
              )}
            </div>

            <div className="cu-add-card">
              <div className="cu-add-card__title">Custom CSS &amp; JS</div>
              <div className="cu-field">
                <div className="cu-field-label">CSS code</div>
                <textarea className="cu-textarea" rows={4} placeholder="/* your custom CSS */"
                  value={settings.customCss} onChange={e => set('customCss', e.target.value)} />
              </div>
              <div className="cu-field">
                <div className="cu-field-label">Javascript code</div>
                <textarea className="cu-textarea" rows={4} placeholder="// your custom JS"
                  value={settings.customJs} onChange={e => set('customJs', e.target.value)} />
              </div>
            </div>

          </AccSection>

        </div>

        {/* ── Right preview ─────────────────────────────────────────────── */}
        <div className="cu-preview">
          <div className="cu-preview__topbar">
            <ChipSelect label="Type"
              options={BUNDLE_TYPES}
              value={previewType}
              onChange={v => {
                setPreviewType(v);
                const url = new URL(window.location.href);
                url.searchParams.set('type', v);
                window.history.replaceState(null, '', url);
              }}
            />
            <ChipSelect label="Discount on"
              options={DISCOUNT_OPTS}
              value={previewDisc}
              onChange={setPreviewDisc}
            />
            <ChipSelect label="Display"
              options={DISPLAY_OPTS}
              value="product"
              onChange={() => {}}
            />
          </div>

          <div className="cu-preview__canvas">
            <PreviewWidget type={previewType} s={settings} />
          </div>
        </div>

      </div>
    </div>
  );
}
