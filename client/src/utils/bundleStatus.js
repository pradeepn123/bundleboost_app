// A bundle's real status is its Active/Draft toggle *combined with* its
// scheduled window. Reading `isActive` alone made a bundle scheduled for next
// month read "Active" today, and one whose end time had passed keep reading
// "Active" forever — so the admin disagreed with what shoppers actually saw
// (the storefront already filters on startAt/endAt, see server/routes/widget.js).

export const STATUS = {
  DRAFT:     'draft',
  SCHEDULED: 'scheduled',
  ACTIVE:    'active',
  EXPIRED:   'expired',
};

const LABELS = {
  [STATUS.DRAFT]:     'Draft',
  [STATUS.SCHEDULED]: 'Scheduled',
  [STATUS.ACTIVE]:    'Active',
  [STATUS.EXPIRED]:   'Expired',
};

/**
 * Resolves what a bundle's status actually is right now.
 * `now` is injectable so this can be tested without faking the clock.
 */
export function getBundleStatus(bundle, now = new Date()) {
  if (!bundle || bundle.isActive === false) {
    return { key: STATUS.DRAFT, label: LABELS[STATUS.DRAFT] };
  }

  const start = bundle.startAt ? new Date(bundle.startAt) : null;
  const end   = bundle.endAt   ? new Date(bundle.endAt)   : null;

  // Guard against unparseable dates rather than silently treating them as "now".
  const validStart = start && !Number.isNaN(start.getTime()) ? start : null;
  const validEnd   = end   && !Number.isNaN(end.getTime())   ? end   : null;

  if (validStart && validStart > now) {
    return { key: STATUS.SCHEDULED, label: LABELS[STATUS.SCHEDULED], at: validStart };
  }
  if (validEnd && validEnd <= now) {
    return { key: STATUS.EXPIRED, label: LABELS[STATUS.EXPIRED], at: validEnd };
  }
  return { key: STATUS.ACTIVE, label: LABELS[STATUS.ACTIVE], until: validEnd };
}

/** True only when shoppers can actually see the bundle right now. */
export function isLiveNow(bundle, now = new Date()) {
  return getBundleStatus(bundle, now).key === STATUS.ACTIVE;
}

/** e.g. "23 Oct 2026, 2:40 PM" — in the admin's own timezone. */
export function formatWhen(date) {
  if (!date) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: 'numeric', minute: '2-digit',
    }).format(date);
  } catch (_) {
    return date.toLocaleString();
  }
}
