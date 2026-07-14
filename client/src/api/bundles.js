import axios from 'axios';

// Persist shop domain across React Router navigations
// Wrap localStorage in try-catch — Safari/Firefox may block storage in third-party iframes
function storageGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function storageSet(key, val) { try { localStorage.setItem(key, val); } catch {} }

const shopFromUrl = new URLSearchParams(window.location.search).get('shop');
if (shopFromUrl) storageSet('bb_shop', shopFromUrl);
const shop = shopFromUrl || storageGet('bb_shop');

// baseURL '/' works in all modes:
//   - React dev server (localhost:3000): package.json proxy forwards /api/* to Express on 3001
//   - ngrok / cloudflared / production: Express serves the build, so relative URLs hit Express
const API = axios.create({
  baseURL: '/',
  withCredentials: true,
});

// Append ?shop= to every request so the server can identify the store
// (session cookies are blocked in third-party iframes in modern browsers)
API.interceptors.request.use((config) => {
  if (shop) {
    config.params = { ...config.params, shop };
  }
  return config;
});

export const getBundles = () => API.get('/api/bundles');
export const getBundle = (id) => API.get(`/api/bundles/${id}`);
export const createBundle = (data) => API.post('/api/bundles', data);
export const updateBundle = (id, data) => API.put(`/api/bundles/${id}`, data);
export const deleteBundle = (id) => API.delete(`/api/bundles/${id}`);
export const searchProducts  = (query) => API.get('/api/bundles/products', { params: { query } });
export const getAnalytics   = (days = 30) => API.get('/api/analytics/summary', { params: { days } });
