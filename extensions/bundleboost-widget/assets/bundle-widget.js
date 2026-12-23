(function () {
  'use strict';

  const BUNDLEBOOST_API = window.BUNDLEBOOST_API || 'https://bundleboost-app.onrender.com';

  const scriptTag = document.currentScript ||
    document.querySelector('script[data-bundleboost]');

  const shop = scriptTag?.getAttribute('data-shop') ||
    window.Shopify?.shop ||
    window.location.hostname;

  const productId = scriptTag?.getAttribute('data-product-id') ||
    (window.ShopifyAnalytics?.meta?.product?.id
      ? String(window.ShopifyAnalytics.meta.product.id)
      : null);

  if (!shop) return;

  // ── Utilities ──────────────────────────────────────────────────────────────
  function getCurrencySymbol() {
    const MAP = {
      USD:'$',EUR:'€',GBP:'£',INR:'₹',CAD:'CA$',AUD:'A$',JPY:'¥',
      CNY:'¥',CHF:'CHF',MXN:'MX$',BRL:'R$',KRW:'₩',SGD:'S$',
      HKD:'HK$',NZD:'NZ$',NOK:'kr',SEK:'kr',DKK:'kr',ZAR:'R',AED:'AED',
    };
    const fmt = window.Shopify?.money_format || '';
    const m = fmt.match(/^([^{]+)/);
    if (m && m[1].trim()) return m[1].trim();
    return MAP[window.Shopify?.currency?.active || 'USD'] || '$';
  }
  const CUR = getCurrencySymbol();
  const money = (n) => `${CUR}${Number(n).toFixed(2)}`;

  async function track(event, data = {}) {
    try {
      await fetch(`${BUNDLEBOOST_API}/api/analytics/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' },
        body: JSON.stringify({ shop, event, ...data }),
      });
    } catch (_) {}
  }

  // ── A/B testing ──────────────────────────────────────────────────────────────
  // Sticky per-visitor bucket, persisted in localStorage so it's stable across page loads.
  function assignAbVariant(bundle) {
    if (!bundle.abTest) return null;
    const key = `bb_ab_${bundle.abTest.id}`;
    try {
      const stored = localStorage.getItem(key);
      if (stored === 'A' || stored === 'B') return stored;
    } catch (_) {}
    const variant = Math.random() * 100 < bundle.abTest.trafficSplitB ? 'B' : 'A';
    try { localStorage.setItem(key, variant); } catch (_) {}
    return variant;
  }

  // Returns a copy of the bundle with variant B's overrides applied (title/discount).
  function applyAbVariant(bundle, variant) {
    if (variant !== 'B' || !bundle.abTest) return bundle;
    const v = bundle.abTest.variant || {};
    const merged = { ...bundle };
    if (v.displayTitle) { merged.name = v.displayTitle; merged.title = v.displayTitle; }
    if (v.discountValue !== undefined && merged.discountTiers?.length) {
      merged.discountTiers = merged.discountTiers.map((t, i) => i === 0
        ? { ...t, discountType: v.discountType || t.discountType, discountValue: v.discountValue }
        : t);
    }
    return merged;
  }

  async function fetchProduct() {
    const match = window.location.pathname.match(/\/products\/([^/?#]+)/);
    if (!match) return null;
    try {
      const r = await fetch(`/products/${match[1]}.js`);
      return r.ok ? r.json() : null;
    } catch (_) { return null; }
  }

  async function fetchBundles() {
    try {
      const url = productId
        ? `${BUNDLEBOOST_API}/api/widget/bundles?shop=${shop}&productId=${productId}`
        : `${BUNDLEBOOST_API}/api/widget/bundles?shop=${shop}`;
      const r = await fetch(url, { headers: { 'ngrok-skip-browser-warning': 'true' } });
      const d = await r.json();
      return d.bundles || [];
    } catch (_) { return []; }
  }

  // Applies the merchant's Customization settings to this widget instance.
  function applyCustomization(root, c) {
    if (!c) return;
    const BW_MAP = [0, 1, 2, 3, 4];
    const bw = BW_MAP[Math.round(c.borderWidth ?? 1)] ?? 1;

    root.style.setProperty('--bb-bg', c.bgType === 'colored' ? (c.bgColor || '#fff') : '#fff');
    root.style.setProperty('--bb-border-color', c.borderColor || '#e2e8f0');
    root.style.setProperty('--bb-border-width', `${bw}px`);
    root.style.setProperty('--bb-radius', `${c.borderRadius ?? 16}px`);
    root.style.setProperty('--bb-text-color', c.textColor || '#0f172a');
    if (c.fontFamily) root.style.setProperty('--bb-font', c.fontFamily);
    root.style.setProperty('--bb-font-size', `${c.fontSize || 15}px`);
    root.style.setProperty('--bb-btn-bg', c.buttonBgColor || 'linear-gradient(135deg, #10b981, #059669)');
    root.style.setProperty('--bb-btn-color', c.buttonTextColor || '#fff');
    root.style.setProperty('--bb-variant-bg', c.variantBgColor || '#fff');
    root.style.setProperty('--bb-variant-border', c.variantBorderColor || '#e2e8f0');
    if (c.badgeEnabled) {
      root.style.setProperty('--bb-badge-bg', c.badgeBgColor || '#10b981');
      root.style.setProperty('--bb-badge-color', c.badgeTextColor || '#fff');
    }

    if (c.customCss) {
      const style = document.createElement('style');
      style.textContent = c.customCss;
      document.head.appendChild(style);
    }
    if (c.customJs) {
      try {
        const script = document.createElement('script');
        script.textContent = c.customJs;
        document.body.appendChild(script);
      } catch (_) {}
    }
  }

  // ── Styles ─────────────────────────────────────────────────────────────────
  const css = document.createElement('style');
  css.textContent = `
    #bb-root {
      font-family: var(--bb-font, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif);
      margin: 24px 0;
      border-radius: var(--bb-radius, 16px);
      overflow: hidden;
      border: var(--bb-border-width, 1.5px) solid var(--bb-border-color, #e2e8f0);
      background: var(--bb-bg, #fff);
      box-shadow: 0 4px 20px rgba(0,0,0,0.08);
    }

    .bb-hero-img { display: block; width: 100%; max-height: 220px; object-fit: cover; }
    /* States the offer's terms when it isn't a plain one-for-one. */
    .bb-bogo-terms {
      margin: 10px 16px 0; padding: 7px 12px;
      background: #f1f5f9; border-radius: 8px;
      font-size: 12px; font-weight: 600; color: #475569;
    }

    /* Inline reason an add-to-cart was rejected (sold out, unpublished, etc.) */
    .bb-cart-error {
      display: none;
      background: #fef2f2;
      border: 1px solid #fca5a5;
      color: #b91c1c;
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 10px;
      font-size: 13px;
      line-height: 1.45;
    }

    /* ── Shared header ── */
    .bb-hd {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      color: #fff;
      padding: 16px 20px;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .bb-hd-icon { font-size: 22px; line-height: 1; }
    .bb-hd-title { font-size: var(--bb-font-size, 15px); font-weight: 700; letter-spacing: 0.2px; }
    .bb-hd-sub { font-size: 12px; color: rgba(255,255,255,0.6); margin-top: 2px; }
    .bb-hd-label {
      background: rgba(255,255,255,0.15); color: #fff;
      font-size: 10px; font-weight: 700; letter-spacing: 0.3px;
      padding: 1px 6px; border-radius: 4px;
    }
    .bb-hd-badge {
      margin-left: auto;
      background: var(--bb-badge-bg, #10b981);
      color: var(--bb-badge-color, #fff);
      font-size: 12px;
      font-weight: 800;
      padding: 5px 12px;
      border-radius: 20px;
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* ── Multi-product items ── */
    .bb-items { padding: 8px 16px 4px; }

    .bb-item {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 4px;
      border-bottom: 1px solid #f1f5f9;
    }
    .bb-item:last-child { border-bottom: none; }

    .bb-item-img {
      width: 64px; height: 64px;
      border-radius: 10px;
      object-fit: cover;
      border: 1px solid #e2e8f0;
      flex-shrink: 0;
      background: #f8fafc;
    }
    .bb-item-placeholder {
      width: 64px; height: 64px;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: #f1f5f9;
      display: flex; align-items: center; justify-content: center;
      font-size: 26px; flex-shrink: 0;
    }
    .bb-item-info { flex: 1; min-width: 0; }
    .bb-item-link { text-decoration: none; color: inherit; display: block; cursor: pointer; }
    .bb-item-link:hover .bb-item-title { text-decoration: underline; }
    .bb-item-title {
      font-size: 13px; font-weight: 600; color: var(--bb-text-color, #0f172a);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      margin-bottom: 3px;
    }
    .bb-item-price { font-size: 13px; color: #64748b; }
    .bb-item-tag {
      display: inline-block; font-size: 10px; font-weight: 700; color: #64748b;
      background: #f1f5f9; border-radius: 4px; padding: 1px 6px; margin-bottom: 3px;
    }
    .bb-item-tag--on { color: #047857; background: #d1fae5; }
    .bb-variant-select {
      margin-top: 6px; max-width: 180px; padding: 5px 8px;
      border: 1px solid var(--bb-variant-border, #e2e8f0); border-radius: 6px;
      font-size: 12px; color: var(--bb-text-color, #0f172a); background: var(--bb-variant-bg, #fff);
    }
    .bb-swatches { display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
    .bb-swatch {
      width: 26px; height: 26px; border-radius: 50%; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      font-size: 9px; font-weight: 700; color: #475569;
      background: var(--bb-variant-bg, #f1f5f9); border: 2px solid transparent;
      box-shadow: 0 0 0 1px var(--bb-variant-border, #e2e8f0);
    }
    .bb-swatch--sel { box-shadow: 0 0 0 2px #10b981; }
    .bb-swatch--oos { opacity: 0.4; cursor: not-allowed; text-decoration: line-through; }
    .bb-item-qty {
      background: #e2e8f0; color: #475569;
      font-size: 12px; font-weight: 700;
      padding: 3px 10px; border-radius: 20px; flex-shrink: 0;
    }
    .bb-plus-sep {
      text-align: center; font-size: 18px; font-weight: 800;
      color: #94a3b8; padding: 0 4px;
    }

    /* ── Volume discount (single-product) ── */
    .bb-prod {
      display: flex; align-items: center; gap: 14px;
      padding: 16px 20px;
      background: #f8fafc;
      border-bottom: 1px solid #e8edf2;
    }
    .bb-prod-img {
      width: 72px; height: 72px; border-radius: 10px;
      object-fit: cover; border: 1px solid #e2e8f0;
      flex-shrink: 0; background: #f1f5f9;
    }
    .bb-prod-placeholder {
      width: 72px; height: 72px; border-radius: 10px;
      border: 1px solid #e2e8f0; background: #f1f5f9;
      display: flex; align-items: center; justify-content: center;
      font-size: 30px; flex-shrink: 0;
    }
    .bb-prod-info { flex: 1; min-width: 0; }
    .bb-prod-title {
      font-size: 14px; font-weight: 700; color: var(--bb-text-color, #0f172a);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 3px;
    }
    .bb-prod-variant { font-size: 12px; color: #64748b; margin-bottom: 6px; }
    .bb-prod-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .bb-prod-price { font-size: 14px; font-weight: 700; color: var(--bb-text-color, #0f172a); }
    .bb-prod-each { font-size: 12px; color: #94a3b8; }
    .bb-qty-pill {
      background: #dbeafe; color: #1d4ed8;
      font-size: 12px; font-weight: 700;
      padding: 3px 10px; border-radius: 20px;
    }

    .bb-section-label {
      padding: 12px 20px 4px;
      font-size: 11px; font-weight: 700;
      color: #94a3b8; text-transform: uppercase; letter-spacing: 0.7px;
    }

    .bb-tiers { padding: 6px 16px 16px; display: flex; flex-direction: column; gap: 9px; }
    .bb-tier {
      display: flex; align-items: center; justify-content: space-between;
      padding: 13px 16px; border-radius: 11px; border: 1.5px solid #e2e8f0;
      cursor: pointer; background: #fff;
      transition: border-color 0.15s, background 0.15s;
      position: relative; overflow: hidden;
    }
    .bb-tier:hover { border-color: #93c5fd; background: #f0f9ff; }
    .bb-tier.bb-sel { border-color: #10b981; background: #f0fdf4; }
    .bb-best-tag {
      position: absolute; top: 0; right: 0;
      background: #dc2626; color: #fff;
      font-size: 10px; font-weight: 800;
      padding: 3px 10px; letter-spacing: 0.5px;
      border-bottom-left-radius: 8px;
    }
    .bb-tier-l { display: flex; align-items: center; gap: 12px; }
    .bb-radio {
      width: 20px; height: 20px; border-radius: 50%;
      border: 2px solid #cbd5e1; flex-shrink: 0;
      transition: all 0.15s;
      display: flex; align-items: center; justify-content: center;
    }
    .bb-tier.bb-sel .bb-radio { border-color: #10b981; background: #10b981; }
    .bb-tier.bb-sel .bb-radio::after {
      content: ''; width: 8px; height: 8px; border-radius: 50%; background: #fff; display: block;
    }
    .bb-tier-qty { font-size: 14px; font-weight: 700; color: var(--bb-text-color, #0f172a); }
    .bb-tier-save { font-size: 12px; color: #64748b; margin-top: 1px; }
    .bb-tier-r { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .bb-pill { font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 20px; letter-spacing: 0.3px; }
    .bb-pill-green { background: #10b981; color: #fff; }
    .bb-pill-orange { background: #f97316; color: #fff; }
    .bb-tier-total { font-size: 15px; font-weight: 800; color: var(--bb-text-color, #0f172a); min-width: 60px; text-align: right; }

    /* ── Shared footer ── */
    .bb-ft {
      padding: 14px 20px 18px;
      border-top: 1px solid #e8edf2;
      background: #f8fafc;
    }
    .bb-summary {
      display: flex; justify-content: space-between; align-items: center;
      margin-bottom: 12px;
    }
    .bb-total-label { font-size: 12px; color: #64748b; margin-bottom: 4px; }
    .bb-total-prices { display: flex; align-items: baseline; gap: 8px; }
    .bb-orig-price { font-size: 14px; color: #94a3b8; text-decoration: line-through; }
    .bb-total-amount { font-size: 20px; font-weight: 800; color: var(--bb-text-color, #0f172a); }
    .bb-savings-pill {
      background: #dcfce7; color: #15803d;
      font-size: 13px; font-weight: 700;
      padding: 6px 14px; border-radius: 24px; flex-shrink: 0;
    }
    .bb-btn {
      width: 100%; padding: 15px;
      background: var(--bb-btn-bg, linear-gradient(135deg, #10b981, #059669));
      color: var(--bb-btn-color, #fff); border: none; border-radius: 10px;
      font-size: 15px; font-weight: 800;
      cursor: pointer; letter-spacing: 0.3px;
      transition: all 0.2s;
      box-shadow: 0 3px 10px rgba(16,185,129,0.3);
    }
    .bb-btn:hover {
      filter: brightness(0.92);
      box-shadow: 0 5px 16px rgba(16,185,129,0.4);
      transform: translateY(-1px);
    }
    .bb-btn:active { transform: translateY(0); }
    .bb-btn:disabled { opacity: 0.65; cursor: not-allowed; transform: none; box-shadow: none; }
    .bb-trust {
      display: flex; align-items: center; justify-content: center;
      gap: 16px; margin-top: 12px; flex-wrap: wrap;
    }
    .bb-trust-item { font-size: 11px; color: #94a3b8; display: flex; align-items: center; gap: 4px; }

    /* ── BOGO reward picker ── */
    .bb-item.bb-selectable { cursor: pointer; border-radius: 10px; }
    /* Multi-select rewards get a tick box rather than a radio. */
    .bb-item-check {
      width: 18px; height: 18px; border-radius: 5px;
      border: 2px solid #cbd5e1; flex-shrink: 0;
      display: flex; align-items: center; justify-content: center;
      transition: all 0.15s;
    }
    .bb-item.bb-sel .bb-item-check { border-color: #10b981; background: #10b981; }
    .bb-item.bb-sel .bb-item-check::after {
      content: ''; width: 5px; height: 9px; margin-top: -2px;
      border: solid #fff; border-width: 0 2px 2px 0;
      transform: rotate(45deg); display: block;
    }
    .bb-item.bb-selectable:hover { background: #f8fafc; }
    .bb-item.bb-sel { background: #f0fdf4; }
    .bb-item-radio {
      width: 18px; height: 18px; border-radius: 50%; flex-shrink: 0;
      border: 2px solid #cbd5e1; display: flex; align-items: center; justify-content: center;
    }
    .bb-item.bb-sel .bb-item-radio { border-color: #10b981; background: #10b981; }
    .bb-item.bb-sel .bb-item-radio::after {
      content: ''; width: 7px; height: 7px; border-radius: 50%; background: #fff; display: block;
    }
    .bb-item-orig { text-decoration: line-through; color: #94a3b8; margin-right: 6px; }
  `;
  document.head.appendChild(css);

  // Shows why an add-to-cart failed, inline, above the button.
  //
  // Shopify rejects the whole request if any single line is unavailable (sold
  // out, unpublished, exceeds stock) and returns a shopper-readable reason.
  // That used to go only to console.error, so the button just silently reset
  // and the shopper was left thinking the store was broken.
  function showCartError(root, message) {
    let box = root.querySelector('.bb-cart-error');
    if (!box) {
      box = document.createElement('div');
      box.className = 'bb-cart-error';
      // Sits directly above the CTA so it can't be missed.
      const btn = root.querySelector('#bb-btn');
      btn?.parentNode?.insertBefore(box, btn);
    }
    box.textContent = message;
    box.style.display = 'block';
  }

  function clearCartError(root) {
    const box = root.querySelector('.bb-cart-error');
    if (box) box.style.display = 'none';
  }

  // Pulls the clearest message out of a /cart/add.js error body.
  function cartErrorMessage(err) {
    if (!err) return 'Could not add this bundle to your cart. Please try again.';
    if (typeof err.description === 'string' && err.description) return err.description;
    if (typeof err.message === 'string' && err.message && err.message !== 'Cart Error') return err.message;
    // Per-line errors come back keyed by variant id.
    if (err.errors && typeof err.errors === 'object') {
      const first = Object.values(err.errors).flat()[0];
      if (typeof first === 'string') return first;
    }
    return 'One of the items in this bundle is unavailable right now.';
  }

  function openCartDrawer() {
    const drawerEl = document.querySelector('cart-drawer');
    if (drawerEl) {
      if (typeof drawerEl.open === 'function') drawerEl.open();
      drawerEl.removeAttribute('hidden');
      drawerEl.setAttribute('open', '');
      drawerEl.classList.remove('is-empty');
    }
    const overlay = document.getElementById('CartDrawer-Overlay');
    if (overlay) overlay.classList.remove('hidden');
    ['cart:refresh', 'cart:updated', 'cart:open', 'theme:cart:open'].forEach((ev) =>
      document.dispatchEvent(new CustomEvent(ev))
    );
  }

  // ── MULTI-PRODUCT BUNDLE (Frequently Bought Together) ─────────────────────
  function renderMultiProductBundle(root, bundle) {
    // Feature the merchant-chosen product first, if one was picked.
    const products = bundle.heroProductId
      ? [...bundle.products].sort((a, b) =>
          (b.productId === bundle.heroProductId) - (a.productId === bundle.heroProductId))
      : bundle.products;
    const tier = bundle.discountTiers[0];
    const showPerItem   = !!bundle.showPricePerItem;
    const hideCompareAt = !!bundle.hideCompareAtPrice;
    const canPickVariant = !!bundle.variantsAllowed;

    // Selected variant index per product (defaults to the merchant-configured variant)
    const sel = products.map((p) => {
      if (!p.variants?.length) return -1;
      const idx = p.variants.findIndex((v) => v.id === p.variantId);
      return idx >= 0 ? idx : 0;
    });

    const activeVariant = (i) => (products[i].variants && sel[i] >= 0) ? products[i].variants[sel[i]] : null;
    const activePrice   = (i) => { const v = activeVariant(i); return v ? v.price : parseFloat(products[i].price || 0); };

    // "Discount application": whether the discount applies to every product in
    // the bundle, or only a merchant-chosen subset.
    const discScope = bundle.discountScope || 'bundle';
    const discIds   = new Set((bundle.discountProductIds || []).map(String));
    const isDiscounted = (p) => discScope !== 'specific' || discIds.has(String(p.productId));

    function calcTotals() {
      const gross = products.reduce((sum, p, i) => sum + activePrice(i) * (p.quantity || 1), 0);
      const discBase = discScope === 'specific'
        ? products.reduce((sum, p, i) => sum + (isDiscounted(p) ? activePrice(i) * (p.quantity || 1) : 0), 0)
        : gross;
      const disc = (tier.discountType === 'none' || !tier.discountValue) ? 0
        : tier.discountType === 'percentage'
          ? discBase * tier.discountValue / 100
          : Math.min(tier.discountValue, discBase);
      return { gross, disc, net: gross - disc };
    }
    const discLabel = tier.discountType === 'percentage'
      ? `${tier.discountValue}% OFF`
      : `${money(tier.discountValue)} OFF`;

    function variantPickerHTML(p, i) {
      if (!canPickVariant || !p.variants || p.variants.length < 2) return '';
      if (bundle.variantSelector === 'swatches') {
        return `<div class="bb-swatches" data-i="${i}">${p.variants.map((v, vi) => `
          <span class="bb-swatch${vi === sel[i] ? ' bb-swatch--sel' : ''}${!v.available ? ' bb-swatch--oos' : ''}" data-vi="${vi}" title="${v.title}">${v.title.slice(0, 2).toUpperCase()}</span>
        `).join('')}</div>`;
      }
      return `
        <select class="bb-variant-select" data-i="${i}">
          ${p.variants.map((v, vi) => `<option value="${vi}" ${vi === sel[i] ? 'selected' : ''} ${!v.available ? 'disabled' : ''}>${v.title}${!v.available ? ' (Sold out)' : ''}</option>`).join('')}
        </select>`;
    }

    function itemsHTML() {
      return products.map((p, i) => {
        const url = p.handle ? `/products/${p.handle}` : null;
        const img = p.image
          ? `<img class="bb-item-img" src="${p.image}" alt="${p.title}" loading="lazy" />`
          : `<div class="bb-item-placeholder">📦</div>`;
        return `
          ${i > 0 ? '<div class="bb-plus-sep">+</div>' : ''}
          <div class="bb-item">
            ${url ? `<a href="${url}" class="bb-item-link">${img}</a>` : img}
            <div class="bb-item-info">
              ${url ? `<a href="${url}" class="bb-item-link bb-item-title">${p.title}</a>` : `<div class="bb-item-title">${p.title}</div>`}
              ${discScope === 'specific' ? `<span class="bb-item-tag${isDiscounted(p) ? ' bb-item-tag--on' : ''}">${isDiscounted(p) ? 'Discounted' : 'Full price'}</span>` : ''}
              ${showPerItem ? `<div class="bb-item-price">${money(activePrice(i))}</div>` : ''}
              ${variantPickerHTML(p, i)}
            </div>
            <span class="bb-item-qty">×${p.quantity || 1}</span>
          </div>`;
      }).join('');
    }

    function render() {
      const { gross, disc, net } = calcTotals();
      root.innerHTML = `
        ${bundle.heroImageUrl ? `<img class="bb-hero-img" src="${bundle.heroImageUrl}" alt="${bundle.name}" loading="lazy" />` : ''}
        <div class="bb-hd">
          <span class="bb-hd-icon">🎁</span>
          <div>
            <div class="bb-hd-title">${bundle.name}</div>
            <div class="bb-hd-sub">Bundle &amp; Save${bundle.discountLabel ? ` · <span class="bb-hd-label">${bundle.discountLabel}</span>` : ''}</div>
          </div>
          <span class="bb-hd-badge">${discLabel}</span>
        </div>
        <div class="bb-items">${itemsHTML()}</div>
        <div class="bb-ft">
          <div class="bb-summary">
            <div>
              <div class="bb-total-label">Bundle total</div>
              <div class="bb-total-prices">
                ${!hideCompareAt ? `<span class="bb-orig-price">${money(gross)}</span>` : ''}
                <span class="bb-total-amount">${money(net)}</span>
              </div>
            </div>
            <div class="bb-savings-pill">Save ${money(disc)}</div>
          </div>
          <button class="bb-btn" id="bb-btn">Add Bundle to Cart — ${money(net)}</button>
          <div class="bb-trust">
            <span class="bb-trust-item">🔒 Secure checkout</span>
            <span class="bb-trust-item">🚚 Fast shipping</span>
            <span class="bb-trust-item">↩️ Easy returns</span>
          </div>
        </div>`;

      root.querySelectorAll('.bb-variant-select').forEach((el) => {
        el.addEventListener('change', () => {
          sel[parseInt(el.dataset.i, 10)] = parseInt(el.value, 10);
          render();
        });
      });
      root.querySelectorAll('.bb-swatch').forEach((el) => {
        el.addEventListener('click', () => {
          const i = parseInt(el.parentElement.dataset.i, 10);
          if (el.classList.contains('bb-swatch--oos')) return;
          sel[i] = parseInt(el.dataset.vi, 10);
          render();
        });
      });

      root.querySelector('#bb-btn').addEventListener('click', async () => {
        const btn = root.querySelector('#bb-btn');
        btn.textContent = 'Adding…';
        btn.disabled = true;
        clearCartError(root);
        try {
          const items = products
            .map((p, i) => {
              const v = activeVariant(i);
              return { id: parseInt(v ? v.id : (p.variantId || p.productId), 10), quantity: p.quantity || 1,
                properties: { '_bundle': bundle.name, '_bundle_id': String(bundle._id), '_discount': discLabel, '_ab_variant': bundle._abVariant } };
            })
            .filter((item) => item.id && !isNaN(item.id));

          if (!items.length) throw new Error('No valid variant IDs');

          const r = await fetch('/cart/add.js', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items }),
          });

          if (r.ok) {
            const activeCode = (bundle.priceRules || [])[0]?.discountCode || bundle.discountCode;
            if (activeCode) fetch(`/discount/${encodeURIComponent(activeCode)}`).catch(() => {});

            openCartDrawer();
            btn.textContent = '✓ Bundle Added to Cart!';
            btn.style.background = 'linear-gradient(135deg, #059669, #047857)';
            const { disc: savedDisc } = calcTotals();
            track('add_to_cart', { bundleId: bundle._id, quantity: items.length, discountSaved: parseFloat(savedDisc.toFixed(2)), variant: bundle._abVariant });
            setTimeout(() => {
              const { net: curNet } = calcTotals();
              btn.textContent = `Add Bundle to Cart — ${money(curNet)}`;
              btn.style.background = '';
              btn.disabled = false;
            }, 2500);
          } else {
            const err = await r.json().catch(() => ({}));
            console.error('[BundleBoost] cart/add.js failed:', err);
            showCartError(root, cartErrorMessage(err));
            btn.textContent = 'Add Bundle to Cart';
            btn.disabled = false;
          }
        } catch (e) {
          console.error('[BundleBoost]', e);
          showCartError(root, 'Could not reach the cart. Please check your connection and try again.');
          btn.textContent = 'Add Bundle to Cart';
          btn.disabled = false;
        }
      });
    }

    render();
    track('widget_view', { bundleId: bundle._id, variant: bundle._abVariant });
  }

  // ── VOLUME DISCOUNT (single product, multiple quantity tiers) ──────────────
  function renderVolumeBundle(root, bundle, tiers, shopifyProduct) {
    const rawPrice = window.ShopifyAnalytics?.meta?.product?.variants?.[0]?.price || 0;
    const basePrice = rawPrice > 100 ? rawPrice / 100 : rawPrice;
    const activeVariantId = window.ShopifyAnalytics?.meta?.product?.variants?.[0]?.id;
    const variant = shopifyProduct?.variants?.find((v) => v.id === activeVariantId)
      || shopifyProduct?.variants?.[0];
    const unitPrice = variant ? variant.price / 100 : basePrice;
    const variantTitle = (variant?.title && variant.title !== 'Default Title') ? variant.title : null;
    const productTitle = shopifyProduct?.title
      || document.querySelector('h1')?.textContent?.trim()
      || bundle.name;
    const productImage = shopifyProduct?.featured_image || shopifyProduct?.images?.[0] || null;

    // Honour the "Selected by default" flag from the admin; fall back to the first tier.
    const defaultIdx = tiers.findIndex((t) => t.selectedByDefault);
    let sel = defaultIdx >= 0 ? defaultIdx : 0;

    function calc(tier) {
      const gross = unitPrice * tier.quantity;
      let disc = 0;
      if (tier.discountType === 'percentage') disc = gross * tier.discountValue / 100;
      else if (tier.discountType === 'fixed') disc = tier.discountValue;
      // 'none' (or a missing/zero value) leaves disc at 0
      return { gross, disc, net: gross - disc };
    }

    function productHTML() {
      const tier = tiers[sel];
      const img = productImage
        ? `<img class="bb-prod-img" src="${productImage}" alt="${productTitle}" />`
        : `<div class="bb-prod-placeholder">📦</div>`;
      return `
        <div class="bb-prod">
          ${img}
          <div class="bb-prod-info">
            <div class="bb-prod-title">${productTitle}</div>
            ${variantTitle ? `<div class="bb-prod-variant">${variantTitle}</div>` : ''}
            <div class="bb-prod-meta">
              <span class="bb-prod-price">${money(unitPrice)}</span>
              <span class="bb-prod-each">each</span>
              <span class="bb-qty-pill">× ${tier.quantity} units</span>
            </div>
          </div>
        </div>`;
    }

    // The recommended tier: 2nd option when there are 3+, otherwise the last.
    const bestIdx = tiers.length >= 3 ? 1 : tiers.length - 1;

    function tierHTML(tier, i) {
      const { disc, net } = calc(tier);
      const isBest = tiers.length > 1 && i === bestIdx;
      const isSel  = i === sel;
      const noDisc = tier.discountType === 'none' || !tier.discountValue;
      const discLabel = tier.discountType === 'percentage'
        ? `${tier.discountValue}% off` : `${money(tier.discountValue)} off`;
      const qtyLabel = tier.allowExtra ? `${tier.quantity}+` : tier.quantity;
      const qtyText = (tier.tierTitle || 'Buy {quantity}').replace(/\{quantity\}/g, qtyLabel);
      const saveText = tier.tierLabel || (noDisc ? 'Standard' : `Save ${discLabel}`);
      const badge = tier.badge || (isBest && !noDisc ? 'MOST POPULAR' : '');
      return `
        <div class="bb-tier${isSel ? ' bb-sel' : ''}" data-i="${i}">
          ${badge ? `<div class="bb-best-tag">${badge}</div>` : ''}
          <div class="bb-tier-l">
            <div class="bb-radio"></div>
            <div>
              <div class="bb-tier-qty">${qtyText}</div>
              <div class="bb-tier-save">${saveText}</div>
            </div>
          </div>
          <div class="bb-tier-r">
            ${noDisc ? '' : `<span class="bb-pill ${isBest ? 'bb-pill-orange' : 'bb-pill-green'}">
              ${tier.discountType === 'percentage' ? `${tier.discountValue}% OFF` : `${money(tier.discountValue)} OFF`}
            </span>`}
            <span class="bb-tier-total">${money(net)}</span>
          </div>
        </div>`;
    }

    function footerHTML() {
      const tier = tiers[sel];
      const { disc, net } = calc(tier);
      return `
        <div class="bb-ft">
          <div class="bb-summary">
            <div>
              <div class="bb-total-label">Bundle total</div>
              <div class="bb-total-amount">${money(net)}</div>
            </div>
            <div class="bb-savings-pill">You save ${money(disc)}</div>
          </div>
          <button class="bb-btn" id="bb-btn">Add ${tier.quantity} to Cart</button>
          <div class="bb-trust">
            <span class="bb-trust-item">🔒 Secure checkout</span>
            <span class="bb-trust-item">🚚 Fast shipping</span>
            <span class="bb-trust-item">↩️ Easy returns</span>
          </div>
        </div>`;
    }

    function render() {
      root.innerHTML = `
        <div class="bb-hd">
          <span class="bb-hd-icon">🎁</span>
          <div>
            <div class="bb-hd-title">Bundle & Save</div>
            <div class="bb-hd-sub">${bundle.name}${bundle.discountLabel ? ` · <span class="bb-hd-label">${bundle.discountLabel}</span>` : ''}</div>
          </div>
        </div>
        ${productHTML()}
        <div class="bb-section-label">Choose your deal</div>
        <div class="bb-tiers">${tiers.map((t, i) => tierHTML(t, i)).join('')}</div>
        ${footerHTML()}`;

      root.querySelectorAll('.bb-tier').forEach((el) => {
        el.addEventListener('click', () => {
          sel = parseInt(el.dataset.i);
          render();
          track('tier_select', { bundleId: bundle._id, quantity: tiers[sel].quantity, variant: bundle._abVariant });
        });
      });

      root.querySelector('#bb-btn').addEventListener('click', async () => {
        const tier = tiers[sel];
        const btn  = root.querySelector('#bb-btn');
        btn.textContent = 'Adding…';
        btn.disabled = true;
        clearCartError(root);
        try {
          const vId = variant?.id || activeVariantId;
          if (!vId) throw new Error('No variant');

          const tierRule  = (bundle.priceRules || []).find((r) => r.tierIndex === sel);
          const activeCode = tierRule?.discountCode || bundle.discountCode || null;

          const r = await fetch('/cart/add.js', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: vId, quantity: tier.quantity,
              properties: {
                '_bundle': bundle.name,
                '_bundle_id': String(bundle._id),
                '_discount': tier.discountType === 'percentage'
                  ? `${tier.discountValue}% off` : money(tier.discountValue) + ' off',
                '_ab_variant': bundle._abVariant,
              },
            }),
          });

          if (r.ok) {
            if (activeCode) fetch(`/discount/${encodeURIComponent(activeCode)}`).catch(() => {});
            openCartDrawer();
            btn.textContent = '✓ Added to Cart!';
            btn.style.background = 'linear-gradient(135deg, #059669, #047857)';
            const { disc } = calc(tier);
            track('add_to_cart', { bundleId: bundle._id, quantity: tier.quantity, discountSaved: parseFloat(disc.toFixed(2)), variant: bundle._abVariant });
            setTimeout(() => {
              btn.textContent = `Add ${tier.quantity} to Cart`;
              btn.style.background = '';
              btn.disabled = false;
            }, 2500);
          } else {
            const err = await r.json().catch(() => ({}));
            console.error('[BundleBoost] cart/add.js failed:', err);
            showCartError(root, cartErrorMessage(err));
            btn.textContent = `Add ${tiers[sel].quantity} to Cart`;
            btn.disabled = false;
          }
        } catch (e) {
          console.error('[BundleBoost]', e);
          showCartError(root, 'Could not reach the cart. Please check your connection and try again.');
          btn.textContent = `Add ${tiers[sel].quantity} to Cart`;
          btn.disabled = false;
        }
      });
    }

    render();
    track('widget_view', { bundleId: bundle._id, variant: bundle._abVariant });
  }

  // ── BOGO (Buy X Get Y) ───────────────────────────────────────────────────────
  function renderBogoBundle(root, bundle) {
    const triggerProduct = bundle.triggerProducts?.[0] || bundle.products?.[0];
    const rewards = bundle.rewardProducts || [];
    // 'choose'/'required' are the legacy names for this setting; normalise so
    // bundles saved before the rename keep behaving the same.
    const singleMode = (bundle.bogoSelRule === 'single' || bundle.bogoSelRule === 'choose')
      && rewards.length > 1;

    const discLabel = bundle.bogoDiscountType === 'free'
      ? 'FREE'
      : bundle.bogoDiscountType === 'percentage'
        ? `${bundle.bogoDiscountValue}% OFF`
        : `${money(bundle.bogoDiscountValue)} OFF`;

    function rewardPrice(p) {
      const gross = parseFloat(p.price || 0);
      const disc  = bundle.bogoDiscountType === 'free' ? gross
        : bundle.bogoDiscountType === 'percentage' ? gross * bundle.bogoDiscountValue / 100
        : Math.min(bundle.bogoDiscountValue, gross);
      return { gross, net: gross - disc };
    }

    // Which reward(s) start selected. The merchant can pre-tick one; otherwise
    // single-select falls back to the first and multi-select starts with all.
    const preIdx = bundle.bogoPreselectedId
      ? rewards.findIndex((p) => String(p.productId) === String(bundle.bogoPreselectedId))
      : -1;
    let sel = preIdx >= 0 ? preIdx : 0;
    // Multi-select mode tracks a set of chosen rewards rather than one index.
    const multiSel = new Set(
      singleMode ? [] : (preIdx >= 0 ? [preIdx] : rewards.map((_, i) => i))
    );
    const isChosen = (i) => (singleMode ? i === sel : multiSel.has(i));

    function triggerHTML() {
      if (!triggerProduct) return '';
      const img = triggerProduct.image
        ? `<img class="bb-prod-img" src="${triggerProduct.image}" alt="${triggerProduct.title}" />`
        : `<div class="bb-prod-placeholder">📦</div>`;
      return `
        <div class="bb-prod">
          ${img}
          <div class="bb-prod-info">
            <div class="bb-prod-title">${triggerProduct.title}</div>
            <div class="bb-prod-meta"><span class="bb-prod-price">${money(triggerProduct.price)}</span></div>
          </div>
        </div>`;
    }

    function rewardRowHTML(p, i) {
      const { gross, net } = rewardPrice(p);
      const url = p.handle ? `/products/${p.handle}` : null;
      const stop = url ? ' onclick="event.stopPropagation()"' : '';
      const img = p.image
        ? `<img class="bb-item-img" src="${p.image}" alt="${p.title}" loading="lazy" />`
        : `<div class="bb-item-placeholder">🎁</div>`;
      const isSel = isChosen(i);
      const priceHTML = net > 0
        ? `<span class="bb-item-orig">${money(gross)}</span><span>${money(net)}</span>`
        : `<span>${money(gross)}</span>`;
      return `
        <div class="bb-item bb-selectable${isSel ? ' bb-sel' : ''}" data-i="${i}">
          <div class="${singleMode ? 'bb-item-radio' : 'bb-item-check'}"></div>
          ${url ? `<a href="${url}" class="bb-item-link"${stop}>${img}</a>` : img}
          <div class="bb-item-info">
            ${url ? `<a href="${url}" class="bb-item-link bb-item-title"${stop}>${p.title}</a>` : `<div class="bb-item-title">${p.title}</div>`}
            <div class="bb-item-price">${priceHTML}</div>
          </div>
          <span class="bb-pill bb-pill-green">${discLabel}</span>
        </div>`;
    }

    function footerHTML() {
      const totalSaved = rewards.reduce(
        (sum, p, i) => sum + (isChosen(i) ? rewardPrice(p).gross - rewardPrice(p).net : 0),
        0
      );
      const btnLabel = bundle.bogoDiscountType === 'free' ? 'Claim your free gift' : 'Add gift to cart';
      return `
        <div class="bb-ft">
          <div class="bb-summary">
            <div class="bb-total-label">You save</div>
            <div class="bb-savings-pill">${money(totalSaved)}</div>
          </div>
          <button class="bb-btn" id="bb-btn">${btnLabel}</button>
          <div class="bb-trust">
            <span class="bb-trust-item">🔒 Secure checkout</span>
            <span class="bb-trust-item">🚚 Fast shipping</span>
          </div>
        </div>`;
    }

    function render() {
      root.innerHTML = `
        <div class="bb-hd">
          <span class="bb-hd-icon">🎁</span>
          <div>
            <div class="bb-hd-title">${bundle.bogoDisplayTitle || bundle.name}</div>
            ${bundle.bogoSubtitle ? `<div class="bb-hd-sub">${bundle.bogoSubtitle}</div>` : ''}
          </div>
        </div>
        ${triggerHTML()}
        ${(bundle.bogoBuyQty > 1 || bundle.bogoGetQty > 1)
          ? `<div class="bb-bogo-terms">Buy ${bundle.bogoBuyQty || 1} &middot; get ${bundle.bogoGetQty || 1} at ${discLabel}</div>`
          : ''}
        <div class="bb-section-label">${
          singleMode ? 'Choose your free gift'
            : rewards.length > 1 ? 'Choose your free gifts'
            : 'Included with this purchase'
        }</div>
        <div class="bb-items">${rewards.map(rewardRowHTML).join('')}</div>
        ${footerHTML()}`;

      if (rewards.length > 1) {
        root.querySelectorAll('.bb-item.bb-selectable').forEach((el) => {
          el.addEventListener('click', () => {
            const i = parseInt(el.dataset.i, 10);
            if (singleMode) {
              sel = i;
            } else if (multiSel.has(i)) {
              // Keep at least one gift selected so the button always does something.
              if (multiSel.size > 1) multiSel.delete(i);
            } else {
              multiSel.add(i);
            }
            render();
          });
        });
      }

      root.querySelector('#bb-btn').addEventListener('click', async () => {
        const btn = root.querySelector('#bb-btn');
        btn.textContent = 'Adding…';
        btn.disabled = true;
        clearCartError(root);
        try {
          // "Buy X get Y" has to put X in the cart as well as Y. Adding only the
          // reward meant the discount's prerequisite (the trigger product) was
          // never met, so Shopify applied nothing and the shopper was charged
          // full price for a gift the widget had advertised as free.
          const props = (extra) => ({
            '_bundle': bundle.name,
            '_bundle_id': String(bundle._id),
            '_ab_variant': bundle._abVariant,
            ...extra,
          });

          // The trigger is the product whose page we're on; fall back to the
          // configured trigger when the offer applies to all products.
          const triggerVariantId = triggerProduct?.variantId
            || window.ShopifyAnalytics?.meta?.product?.variants?.[0]?.id
            || triggerProduct?.productId;

          // The price rule only fires once the cart holds `bogoBuyQty` of X and
          // grants the discount on `bogoGetQty` of Y, so the quantities added
          // here have to match or the shopper sees no discount.
          const buyQty = Math.max(1, bundle.bogoBuyQty || 1);
          const getQty = Math.max(1, bundle.bogoGetQty || 1);

          const chosen = rewards.filter((_, i) => isChosen(i));
          const lines = [
            ...(triggerVariantId
              ? [{ id: parseInt(triggerVariantId, 10), quantity: buyQty, properties: props({ '_bogo_role': 'trigger' }) }]
              : []),
            ...chosen.map((p) => ({
              id: parseInt(p.variantId || p.productId, 10),
              quantity: getQty,
              properties: props({ '_bogo_gift': discLabel }),
            })),
          ].filter((item) => item.id && !isNaN(item.id));

          // The same variant can sit on both sides of the offer; merge rather
          // than sending two lines for it, which Shopify would reject.
          const byVariant = new Map();
          for (const line of lines) {
            const existing = byVariant.get(line.id);
            if (existing) existing.quantity += line.quantity;
            else byVariant.set(line.id, { ...line });
          }
          const items = [...byVariant.values()];

          if (!items.length) throw new Error('No valid variant IDs');

          const r = await fetch('/cart/add.js', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items }),
          });

          if (r.ok) {
            const activeCode = (bundle.priceRules || [])[0]?.discountCode || bundle.discountCode;
            if (activeCode) fetch(`/discount/${encodeURIComponent(activeCode)}`).catch(() => {});

            openCartDrawer();
            btn.textContent = '✓ Added to Cart!';
            btn.style.background = 'linear-gradient(135deg, #059669, #047857)';
            const saved = chosen.reduce((sum, p) => sum + (rewardPrice(p).gross - rewardPrice(p).net), 0);
            track('add_to_cart', { bundleId: bundle._id, quantity: items.length, discountSaved: parseFloat(saved.toFixed(2)), variant: bundle._abVariant });
            setTimeout(() => {
              btn.textContent = bundle.bogoDiscountType === 'free' ? 'Claim your free gift' : 'Add gift to cart';
              btn.style.background = '';
              btn.disabled = false;
            }, 2500);
          } else {
            const err = await r.json().catch(() => ({}));
            console.error('[BundleBoost] cart/add.js failed:', err);
            showCartError(root, cartErrorMessage(err));
            btn.textContent = bundle.bogoDiscountType === 'free' ? 'Claim your free gift' : 'Add gift to cart';
            btn.disabled = false;
          }
        } catch (e) {
          console.error('[BundleBoost]', e);
          showCartError(root, 'Could not reach the cart. Please check your connection and try again.');
          btn.textContent = bundle.bogoDiscountType === 'free' ? 'Claim your free gift' : 'Add gift to cart';
          btn.disabled = false;
        }
      });
    }

    render();
    track('widget_view', { bundleId: bundle._id, variant: bundle._abVariant });
  }

  // ── Main init ──────────────────────────────────────────────────────────────
  async function init() {
    const [bundles, shopifyProduct] = await Promise.all([fetchBundles(), fetchProduct()]);
    if (!bundles.length) return;

    const rawBundle = bundles[0];
    const abVariant = assignAbVariant(rawBundle);
    const bundle = applyAbVariant(rawBundle, abVariant);
    bundle._abVariant = abVariant;
    const isBogo = bundle.bundleType === 'bogo';
    const tiers  = bundle.discountTiers || [];
    if (!isBogo && !tiers.length) return;
    if (isBogo && !(bundle.rewardProducts || []).length) return;

    const anchor =
      document.querySelector('form[action*="/cart/add"]') ||
      document.querySelector('.product-form') ||
      document.querySelector('#product-form') ||
      document.querySelector('[data-product-form]') ||
      document.querySelector('.product__info-wrapper') ||
      document.querySelector('main') ||
      document.body;
    if (!anchor) return;

    const root = document.createElement('div');
    root.id = 'bb-root';
    applyCustomization(root, bundle.customization);

    try {
      // Pick the layout from the bundle's own type, not from how many products
      // it happens to hold. Counting products meant a Fixed bundle containing a
      // single product fell through to the volume renderer — losing its variant
      // picker and per-item rows, and showing quantity tiers it never had.
      const productCount = (bundle.products || []).length;
      if (isBogo) {
        renderBogoBundle(root, bundle);
      } else if (bundle.bundleType === 'fixed' || bundle.bundleType === 'mix_match' || productCount >= 2) {
        renderMultiProductBundle(root, bundle);
      } else {
        // Volume discount: one product, several quantity tiers.
        renderVolumeBundle(root, bundle, tiers, shopifyProduct);
      }
    } catch (e) {
      console.error('[BundleBoost] render error:', e);
      return;
    }

    anchor.insertAdjacentElement('afterend', root);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
