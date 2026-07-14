(function () {
  'use strict';

  const BUNDLEBOOST_API = 'https://fool-speculate-pumice.ngrok-free.dev'; // update with your ngrok URL

  // ── Config from script tag ─────────────────────────────────────────────────
  const scriptTag = document.currentScript ||
    document.querySelector('script[data-bundleboost]');

  const shop = scriptTag?.getAttribute('data-shop') ||
    window.Shopify?.shop ||
    window.location.hostname;

  // productId is optional — widget shows all store bundles if not found
  const productId = scriptTag?.getAttribute('data-product-id') ||
    (window.ShopifyAnalytics?.meta?.product?.id
      ? String(window.ShopifyAnalytics.meta.product.id)
      : window.meta?.product?.id
        ? String(window.meta.product.id)
        : null);

  if (!shop) return;

  // ── Inject styles ──────────────────────────────────────────────────────────
  const style = document.createElement('style');
  style.textContent = `
    .bb-widget {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      margin: 20px 0;
      border-radius: 12px;
      overflow: hidden;
      border: 1.5px solid #e8e8e8;
      background: #fff;
    }
    .bb-header {
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      color: #fff;
      padding: 14px 20px;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .bb-header-icon {
      font-size: 20px;
    }
    .bb-header-title {
      font-size: 15px;
      font-weight: 600;
      letter-spacing: 0.3px;
    }
    .bb-tiers {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .bb-tier {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      border-radius: 8px;
      border: 2px solid #e8e8e8;
      cursor: pointer;
      transition: all 0.2s ease;
      background: #fafafa;
    }
    .bb-tier:hover {
      border-color: #008060;
      background: #f0faf6;
    }
    .bb-tier.bb-selected {
      border-color: #008060;
      background: #f0faf6;
    }
    .bb-tier-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .bb-tier-radio {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 2px solid #ccc;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: all 0.2s;
    }
    .bb-tier.bb-selected .bb-tier-radio {
      border-color: #008060;
      background: #008060;
    }
    .bb-tier.bb-selected .bb-tier-radio::after {
      content: '';
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #fff;
      display: block;
    }
    .bb-tier-qty {
      font-size: 14px;
      font-weight: 600;
      color: #1a1a1a;
    }
    .bb-tier-label {
      font-size: 13px;
      color: #6b7280;
    }
    .bb-tier-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .bb-badge {
      background: #008060;
      color: #fff;
      font-size: 12px;
      font-weight: 600;
      padding: 3px 10px;
      border-radius: 20px;
    }
    .bb-badge-best {
      background: #e67e22;
    }
    .bb-price {
      font-size: 14px;
      font-weight: 600;
      color: #1a1a1a;
    }
    .bb-footer {
      padding: 0 16px 16px;
    }
    .bb-add-btn {
      width: 100%;
      padding: 14px;
      background: #008060;
      color: #fff;
      border: none;
      border-radius: 8px;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.2s;
      letter-spacing: 0.3px;
    }
    .bb-add-btn:hover {
      background: #006e52;
    }
    .bb-add-btn:active {
      transform: scale(0.99);
    }
    .bb-savings {
      text-align: center;
      font-size: 12px;
      color: #008060;
      margin-top: 8px;
      font-weight: 500;
    }
  `;
  document.head.appendChild(style);

  // ── Fetch bundles for this product ─────────────────────────────────────────
  async function fetchBundles() {
    try {
      const url = productId
        ? `${BUNDLEBOOST_API}/api/widget/bundles?shop=${shop}&productId=${productId}`
        : `${BUNDLEBOOST_API}/api/widget/bundles?shop=${shop}`;
      const res = await fetch(url, {
        headers: {
          'ngrok-skip-browser-warning': 'true',
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json();
      return data.bundles || [];
    } catch (err) {
      console.error('[BundleBoost] Failed to fetch bundles:', err);
      return [];
    }
  }

  // ── Get current product price ──────────────────────────────────────────────
  function getProductPrice() {
    return window.ShopifyAnalytics?.meta?.product?.variants?.[0]?.price || 0;
  }

  // ── Render widget ──────────────────────────────────────────────────────────
  function renderWidget(bundles) {
    if (!bundles.length) return;

    const bundle = bundles[0];
    const tiers = bundle.discountTiers || [];
    if (!tiers.length) return;

    const rawPrice = getProductPrice();
    const basePrice = rawPrice > 100 ? rawPrice / 100 : rawPrice; // handle cents vs decimal

    // Find the best injection point — try many selectors then fall back to main content
    const form =
      document.querySelector('form[action*="/cart/add"]') ||
      document.querySelector('.product-form') ||
      document.querySelector('#product-form') ||
      document.querySelector('[data-product-form]') ||
      document.querySelector('.product__info-wrapper') ||
      document.querySelector('.product-single__meta') ||
      document.querySelector('[data-product-single-active]') ||
      document.querySelector('main') ||
      document.querySelector('.main-content') ||
      document.body;

    if (!form) return;

    const widget = document.createElement('div');
    widget.className = 'bb-widget';
    widget.id = 'bundleboost-widget';

    let selectedTierIndex = 0;

    const getTierHTML = (tier, index) => {
      const totalPrice = basePrice * tier.quantity;
      const discount = tier.discountType === 'percentage'
        ? (totalPrice * tier.discountValue / 100)
        : tier.discountValue;
      const finalPrice = (totalPrice - discount).toFixed(2);
      const isBest = index === tiers.length - 1 && tiers.length > 1;

      return `
        <div class="bb-tier ${index === selectedTierIndex ? 'bb-selected' : ''}"
             data-index="${index}"
             data-qty="${tier.quantity}"
             data-discount-type="${tier.discountType}"
             data-discount-value="${tier.discountValue}">
          <div class="bb-tier-left">
            <div class="bb-tier-radio"></div>
            <div>
              <div class="bb-tier-qty">Buy ${tier.quantity}</div>
              <div class="bb-tier-label">
                ${tier.discountType === 'percentage'
                  ? `Save ${tier.discountValue}%`
                  : `Save ₹${tier.discountValue}`}
              </div>
            </div>
          </div>
          <div class="bb-tier-right">
            ${isBest ? '<span class="bb-badge bb-badge-best">Best Value</span>' : ''}
            <span class="bb-badge">
              ${tier.discountType === 'percentage'
                ? `${tier.discountValue}% OFF`
                : `₹${tier.discountValue} OFF`}
            </span>
            <span class="bb-price">₹${finalPrice}</span>
          </div>
        </div>
      `;
    };

    const getSelectedTier = () => tiers[selectedTierIndex];

    const getSavingsText = () => {
      const tier = getSelectedTier();
      const totalPrice = basePrice * tier.quantity;
      const discount = tier.discountType === 'percentage'
        ? (totalPrice * tier.discountValue / 100)
        : tier.discountValue;
      return `You save ₹${discount.toFixed(2)} with this bundle!`;
    };

    widget.innerHTML = `
      <div class="bb-header">
        <span class="bb-header-icon">🎁</span>
        <span class="bb-header-title">${bundle.title} — Volume Discounts</span>
      </div>
      <div class="bb-tiers">
        ${tiers.map((tier, i) => getTierHTML(tier, i)).join('')}
      </div>
      <div class="bb-footer">
        <button class="bb-add-btn" id="bb-add-btn">
          Add Bundle to Cart
        </button>
        <div class="bb-savings" id="bb-savings">${getSavingsText()}</div>
      </div>
    `;

    // Insert after form
    form.insertAdjacentElement('afterend', widget);

    // ── Event Listeners ──────────────────────────────────────────────────────

    // Tier selection
    widget.querySelectorAll('.bb-tier').forEach((tierEl) => {
      tierEl.addEventListener('click', () => {
        selectedTierIndex = parseInt(tierEl.dataset.index);

        widget.querySelectorAll('.bb-tier').forEach((el) => {
          el.classList.remove('bb-selected');
        });
        tierEl.classList.add('bb-selected');

        document.getElementById('bb-savings').textContent = getSavingsText();
      });
    });

    // Add to cart
    document.getElementById('bb-add-btn').addEventListener('click', async () => {
      const tier = getSelectedTier();
      const btn = document.getElementById('bb-add-btn');
      btn.textContent = 'Adding...';
      btn.disabled = true;

      try {
        // Add item to cart with quantity
        const variantId = window.ShopifyAnalytics?.meta?.product?.variants?.[0]?.id;
        if (!variantId) throw new Error('No variant found');

        const response = await fetch('/cart/add.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: variantId,
            quantity: tier.quantity,
            properties: {
              '_bundle': bundle.title,
              '_discount': tier.discountType === 'percentage'
                ? `${tier.discountValue}% off`
                : `₹${tier.discountValue} off`,
            },
          }),
        });

        if (response.ok) {
          btn.textContent = '✓ Added to Cart!';
          btn.style.background = '#2d6a4f';
          setTimeout(() => {
            btn.textContent = 'Add Bundle to Cart';
            btn.style.background = '';
            btn.disabled = false;
          }, 2500);

          // Open cart drawer if it exists
          document.dispatchEvent(new CustomEvent('cart:refresh'));
          const cartDrawer = document.querySelector('cart-drawer');
          if (cartDrawer) cartDrawer.open?.();
        }
      } catch (err) {
        console.error('[BundleBoost] Add to cart failed:', err);
        btn.textContent = 'Add Bundle to Cart';
        btn.disabled = false;
      }
    });
  }

  // ── Init ───────────────────────────────────────────────────────────────────
  async function init() {
    const bundles = await fetchBundles();
    renderWidget(bundles);
  }

  // Wait for DOM
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();