// Tests for logic where a wrong answer costs money or silently loses a
// merchant's saved settings.
const test = require('node:test');
const assert = require('node:assert');

const { planKeyForCharge } = require('../routes/billing');
const { PLANS } = require('../controllers/billing');
const {
  resolveTypeSettings, resolveFullMap, DEFAULT_TYPE_SETTINGS, BUNDLE_TYPES,
} = require('../utils/customization');

// ── Billing: which plan a charge unlocks ────────────────────────────────────
test('planKeyForCharge maps an approved charge to its plan by name', () => {
  assert.equal(planKeyForCharge({ name: 'BundleBoost Starter', price: '14.99' }), 'starter');
  assert.equal(planKeyForCharge({ name: 'BundleBoost Growth', price: '29.99' }), 'growth');
});

test('planKeyForCharge is case-insensitive on the charge name', () => {
  assert.equal(planKeyForCharge({ name: 'bundleboost starter', price: '14.99' }), 'starter');
});

test('planKeyForCharge falls back to price when the name is unfamiliar', () => {
  assert.equal(planKeyForCharge({ name: 'Renamed Plan', price: '29.99' }), 'growth');
});

test('planKeyForCharge refuses to grant a tier for an unrecognised charge', () => {
  // The callback refuses to upgrade on null, so a bogus charge can't unlock a plan.
  assert.equal(planKeyForCharge({ name: 'Something Else', price: '0.01' }), null);
  assert.equal(planKeyForCharge(null), null);
  assert.equal(planKeyForCharge({}), null);
});

test('planKeyForCharge never resolves to the free plan', () => {
  // Free has price 0; a zero-priced charge must not be treated as a paid tier.
  assert.equal(planKeyForCharge({ name: 'BundleBoost Free', price: '0' }), null);
});

test('a cheap charge cannot be relabelled as the expensive plan', () => {
  // This is the escalation the callback used to allow: approve Starter, then
  // claim Growth via the query string. The plan now comes only from the charge.
  const starterCharge = { name: 'BundleBoost Starter', price: '14.99' };
  assert.equal(planKeyForCharge(starterCharge), 'starter');
  assert.notEqual(planKeyForCharge(starterCharge), 'growth');
});

test('every paid plan defined in PLANS is resolvable from its own charge', () => {
  for (const [key, plan] of Object.entries(PLANS)) {
    if (plan.price === 0) continue;
    const resolved = planKeyForCharge({ name: `BundleBoost ${plan.name}`, price: String(plan.price) });
    assert.equal(resolved, key, `${key} should resolve from its own charge`);
  }
});

// ── Customization: per-type settings + legacy migration ─────────────────────
test('resolveTypeSettings returns defaults when a shop has saved nothing', () => {
  assert.deepEqual(resolveTypeSettings(null, 'fixed'), DEFAULT_TYPE_SETTINGS);
  assert.deepEqual(resolveTypeSettings(undefined, 'volume'), DEFAULT_TYPE_SETTINGS);
  assert.deepEqual(resolveTypeSettings({}, 'bogo'), DEFAULT_TYPE_SETTINGS);
});

test('resolveTypeSettings returns only the requested type, merged over defaults', () => {
  const stored = {
    fixed:  { bgColor: '#FF0000', textColor: '#111111' },
    volume: { bgColor: '#00FF00' },
  };
  const fixed = resolveTypeSettings(stored, 'fixed');
  assert.equal(fixed.bgColor, '#FF0000');
  assert.equal(fixed.textColor, '#111111');
  // Unsaved keys still come back, so the widget never reads undefined.
  assert.equal(fixed.borderRadius, DEFAULT_TYPE_SETTINGS.borderRadius);
  // One type's colours must not bleed into another's.
  assert.equal(resolveTypeSettings(stored, 'volume').bgColor, '#00FF00');
  assert.equal(resolveTypeSettings(stored, 'bogo').bgColor, DEFAULT_TYPE_SETTINGS.bgColor);
});

test('resolveTypeSettings migrates the old flat shape to every bundle type', () => {
  // Shops that customized before per-type settings existed stored one flat
  // object. Those settings must survive rather than silently reset to default.
  const legacy = { bgType: 'colored', bgColor: '#123456', borderRadius: 20 };
  for (const type of BUNDLE_TYPES) {
    const resolved = resolveTypeSettings(legacy, type);
    assert.equal(resolved.bgColor, '#123456', `${type} should inherit legacy colour`);
    assert.equal(resolved.borderRadius, 20);
    assert.equal(resolved.textColor, DEFAULT_TYPE_SETTINGS.textColor);
  }
});

test('resolveFullMap always returns an entry for every bundle type', () => {
  const map = resolveFullMap({ fixed: { bgColor: '#ABCDEF' } });
  for (const type of BUNDLE_TYPES) {
    assert.ok(map[type], `${type} missing from map`);
    assert.equal(typeof map[type].bgType, 'string');
  }
  assert.equal(map.fixed.bgColor, '#ABCDEF');
  assert.equal(map.bogo.bgColor, DEFAULT_TYPE_SETTINGS.bgColor);
});

test('resolveFullMap applies legacy flat settings across all types', () => {
  const map = resolveFullMap({ bgType: 'colored', buttonBgColor: '#0000FF' });
  for (const type of BUNDLE_TYPES) {
    assert.equal(map[type].buttonBgColor, '#0000FF');
  }
});

test('resolveFullMap does not share one object between types', () => {
  // A shared reference would make editing one bundle type change them all.
  const map = resolveFullMap(null);
  map.fixed.bgColor = '#MUTATED';
  assert.notEqual(map.volume.bgColor, '#MUTATED');
});
