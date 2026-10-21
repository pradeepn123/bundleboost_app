import API from './shopifyClient';

// Persist shop domain across React Router navigations — used for UI purposes only
// (e.g. building links); the actual API calls are authenticated via session token,
// not this value, so it being stale/spoofed can't grant access to anything.
function storageSet(key, val) { try { localStorage.setItem(key, val); } catch {} }

const shopFromUrl = new URLSearchParams(window.location.search).get('shop');
if (shopFromUrl) storageSet('bb_shop', shopFromUrl);

export const getBundles = () => API.get('/api/bundles');
export const getBundle = (id) => API.get(`/api/bundles/${id}`);
export const createBundle = (data) => API.post('/api/bundles', data);
export const updateBundle = (id, data) => API.put(`/api/bundles/${id}`, data);
export const deleteBundle = (id) => API.delete(`/api/bundles/${id}`);
export const searchProducts  = (query) => API.get('/api/bundles/products', { params: { query } });
export const getAnalytics   = (days = 30) => API.get('/api/analytics/summary', { params: { days } });

// Widget appearance settings, keyed by bundle type — the live preview reads the
// same values the storefront widget does.
export const getCustomization = () => API.get('/api/shop/customization');

// Whether the storefront widget has actually rendered yet (i.e. the merchant
// turned the theme app embed on) plus a deep link to the theme editor.
export const getSetupStatus = () => API.get('/api/shop/setup-status');

export const getAbTest   = (bundleId) => API.get(`/api/bundles/${bundleId}/ab-test`);
export const startAbTest = (bundleId, data) => API.post(`/api/bundles/${bundleId}/ab-test`, data);
export const stopAbTest  = (bundleId, applyWinner) => API.post(`/api/bundles/${bundleId}/ab-test/stop`, { applyWinner });
