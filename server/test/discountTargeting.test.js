// Which products a discount code may apply to is the highest-stakes logic in
// the app: get it wrong and the code becomes a freely shareable discount on the
// merchant's whole catalogue. These lock in the rules.
const test = require('node:test');
const assert = require('node:assert');

const { resolveTierTargeting } = require('../services/shopifyDiscount');

const tier = (over = {}) => ({ quantity: 2, discountType: 'percentage', discountValue: 10, ...over });
const prods = (...ids) => ids.map((id) => ({ productId: String(id) }));

test('a tier with a real discount targets exactly the bundle products', () => {
  const r = resolveTierTargeting({ products: prods(111, 222) }, tier());
  assert.equal(r.skip, false);
  assert.deepEqual(r.targetProductIds, [111, 222]);
});

test('a no-discount tier creates nothing', () => {
  // The "buy 1" baseline on every new volume bundle. It used to create a real
  // Shopify code worth -0.0, cluttering the merchant's Discounts admin.
  assert.equal(resolveTierTargeting({ products: prods(1) }, tier({ discountType: 'none', discountValue: 0 })).skip, true);
  assert.equal(resolveTierTargeting({ products: prods(1) }, tier({ discountValue: 0 })).skip, true);
  assert.equal(resolveTierTargeting({ products: prods(1) }, tier({ discountValue: null })).skip, true);
});

test('no products and no explicit "all products" creates nothing', () => {
  // THE money leak: an empty products array used to fall back to
  // target_selection:'all', producing a shop-wide code. The code is visible in
  // the storefront widget's network traffic, so it could be shared freely.
  const r = resolveTierTargeting({ products: [] }, tier());
  assert.equal(r.skip, true);
  assert.equal(r.reason, 'no-target-products');

  assert.equal(resolveTierTargeting({}, tier()).skip, true);
  assert.equal(resolveTierTargeting({ products: [], appliesToType: 'specific' }, tier()).skip, true);
  assert.equal(resolveTierTargeting({ products: [], appliesToType: 'group' }, tier()).skip, true);
});

test('a shop-wide rule is only allowed when the merchant explicitly chose it', () => {
  const r = resolveTierTargeting({ products: [], appliesToType: 'all' }, tier());
  assert.equal(r.skip, false);
  assert.deepEqual(r.targetProductIds, []); // empty ⇒ caller emits target_selection:'all'
});

test('a fixed bundle set to "specific products only" narrows to that subset', () => {
  const r = resolveTierTargeting({
    bundleType: 'fixed',
    products: prods(111, 222, 333),
    discountScope: 'specific',
    discountProductIds: ['222'],
  }, tier());
  assert.equal(r.skip, false);
  assert.deepEqual(r.targetProductIds, [222]);
});

test('a fixed bundle on "entire bundle" targets all of its products', () => {
  const r = resolveTierTargeting({
    bundleType: 'fixed',
    products: prods(111, 222),
    discountScope: 'bundle',
    discountProductIds: ['222'],
  }, tier());
  assert.deepEqual(r.targetProductIds, [111, 222]);
});

test('"specific products only" with an empty list falls back to the bundle, not the shop', () => {
  // An empty subset must never widen the blast radius.
  const r = resolveTierTargeting({
    bundleType: 'fixed',
    products: prods(111),
    discountScope: 'specific',
    discountProductIds: [],
  }, tier());
  assert.deepEqual(r.targetProductIds, [111]);
});

test('unparseable product ids are dropped, and cannot silently widen the rule', () => {
  // If every id is junk the result is "no targets", which skips — it must not
  // become a shop-wide rule.
  const r = resolveTierTargeting({ products: [{ productId: 'abc' }, { productId: '' }] }, tier());
  assert.equal(r.skip, true);
  assert.equal(r.reason, 'no-target-products');

  const mixed = resolveTierTargeting({ products: [{ productId: 'abc' }, { productId: '777' }] }, tier());
  assert.deepEqual(mixed.targetProductIds, [777]);
});

test('a fixed-amount tier is targeted the same way as a percentage tier', () => {
  const r = resolveTierTargeting({ products: prods(5) }, tier({ discountType: 'fixed', discountValue: 3 }));
  assert.equal(r.skip, false);
  assert.deepEqual(r.targetProductIds, [5]);
});
