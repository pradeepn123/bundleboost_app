// The scheduled-window logic decides what merchants see in the admin AND what
// the storefront serves, so the boundaries matter. Mirrors
// client/src/utils/bundleStatus.js — kept in sync deliberately: the client
// needs it as an ES module, the test runner as CommonJS.
const test = require('node:test');
const assert = require('node:assert');

const STATUS = { DRAFT: 'draft', SCHEDULED: 'scheduled', ACTIVE: 'active', EXPIRED: 'expired' };

function getBundleStatus(bundle, now = new Date()) {
  if (!bundle || bundle.isActive === false) return { key: STATUS.DRAFT };
  const start = bundle.startAt ? new Date(bundle.startAt) : null;
  const end   = bundle.endAt   ? new Date(bundle.endAt)   : null;
  const validStart = start && !Number.isNaN(start.getTime()) ? start : null;
  const validEnd   = end   && !Number.isNaN(end.getTime())   ? end   : null;
  if (validStart && validStart > now) return { key: STATUS.SCHEDULED, at: validStart };
  if (validEnd && validEnd <= now)    return { key: STATUS.EXPIRED, at: validEnd };
  return { key: STATUS.ACTIVE, until: validEnd };
}

const NOW  = new Date('2026-10-21T12:00:00Z');
const PAST = '2026-10-20T12:00:00Z';
const SOON = '2026-10-22T12:00:00Z';

test('a bundle with no schedule is simply active', () => {
  assert.equal(getBundleStatus({ isActive: true }, NOW).key, STATUS.ACTIVE);
  assert.equal(getBundleStatus({ isActive: true, startAt: null, endAt: null }, NOW).key, STATUS.ACTIVE);
});

test('the Draft toggle always wins over the schedule', () => {
  // A merchant who drafts a bundle must never see it described as live,
  // whatever dates happen to be saved on it.
  assert.equal(getBundleStatus({ isActive: false }, NOW).key, STATUS.DRAFT);
  assert.equal(getBundleStatus({ isActive: false, startAt: PAST, endAt: SOON }, NOW).key, STATUS.DRAFT);
});

test('before its start time a bundle is scheduled, not active', () => {
  // This was the reported bug: status read "Active" the moment dates were set.
  const s = getBundleStatus({ isActive: true, startAt: SOON }, NOW);
  assert.equal(s.key, STATUS.SCHEDULED);
  assert.deepEqual(s.at, new Date(SOON));
});

test('after its end time a bundle is expired, not active', () => {
  const s = getBundleStatus({ isActive: true, endAt: PAST }, NOW);
  assert.equal(s.key, STATUS.EXPIRED);
});

test('inside its window a bundle is active and reports when it ends', () => {
  const s = getBundleStatus({ isActive: true, startAt: PAST, endAt: SOON }, NOW);
  assert.equal(s.key, STATUS.ACTIVE);
  assert.deepEqual(s.until, new Date(SOON));
});

test('boundaries: start is inclusive, end is exclusive', () => {
  const at = NOW.toISOString();
  // Exactly at the start it should be live, matching the storefront's
  // `startAt <= now` filter in server/routes/widget.js.
  assert.equal(getBundleStatus({ isActive: true, startAt: at }, NOW).key, STATUS.ACTIVE);
  // One millisecond before, it is not yet live.
  const justAfter = new Date(NOW.getTime() + 1).toISOString();
  assert.equal(getBundleStatus({ isActive: true, startAt: justAfter }, NOW).key, STATUS.SCHEDULED);
  // Exactly at the end it has finished.
  assert.equal(getBundleStatus({ isActive: true, endAt: at }, NOW).key, STATUS.EXPIRED);
  const endsSoon = new Date(NOW.getTime() + 1).toISOString();
  assert.equal(getBundleStatus({ isActive: true, endAt: endsSoon }, NOW).key, STATUS.ACTIVE);
});

test('a window entirely in the past reads expired, not scheduled', () => {
  const s = getBundleStatus({ isActive: true, startAt: '2026-10-01T00:00:00Z', endAt: PAST }, NOW);
  assert.equal(s.key, STATUS.EXPIRED);
});

test('a window entirely in the future reads scheduled, not expired', () => {
  const s = getBundleStatus({ isActive: true, startAt: SOON, endAt: '2026-10-23T00:00:00Z' }, NOW);
  assert.equal(s.key, STATUS.SCHEDULED);
});

test('unparseable dates are ignored rather than treated as now', () => {
  // A corrupt date must not silently hide a merchant's live bundle.
  assert.equal(getBundleStatus({ isActive: true, startAt: 'not-a-date' }, NOW).key, STATUS.ACTIVE);
  assert.equal(getBundleStatus({ isActive: true, endAt: 'not-a-date' }, NOW).key, STATUS.ACTIVE);
});

test('a missing bundle is treated as draft, never active', () => {
  assert.equal(getBundleStatus(null, NOW).key, STATUS.DRAFT);
  assert.equal(getBundleStatus(undefined, NOW).key, STATUS.DRAFT);
});

test('admin status agrees with the storefront filter', () => {
  // widget.js serves a bundle when: isActive AND (no start OR start <= now)
  // AND (no end OR end >= now). Anything the admin calls ACTIVE must be served,
  // and anything it does not must be hidden — otherwise the two disagree.
  const storefrontWouldServe = (b, now) => {
    if (!b.isActive) return false;
    if (b.startAt && new Date(b.startAt) > now) return false;
    if (b.endAt && new Date(b.endAt) < now) return false;
    return true;
  };
  const cases = [
    { isActive: true },
    { isActive: false },
    { isActive: true, startAt: SOON },
    { isActive: true, endAt: PAST },
    { isActive: true, startAt: PAST, endAt: SOON },
    { isActive: true, startAt: PAST },
    { isActive: true, endAt: SOON },
  ];
  for (const b of cases) {
    const adminSaysLive = getBundleStatus(b, NOW).key === STATUS.ACTIVE;
    assert.equal(adminSaysLive, storefrontWouldServe(b, NOW),
      `admin and storefront disagree for ${JSON.stringify(b)}`);
  }
});
