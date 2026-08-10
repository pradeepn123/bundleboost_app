import axios from 'axios';

// baseURL '/' works in all modes:
//   - React dev server (localhost:3000): package.json proxy forwards /api/* to Express on 3001
//   - ngrok / cloudflared / production: Express serves the build, so relative URLs hit Express
const API = axios.create({ baseURL: '/' });

// Attaches a fresh Shopify session token to every request. App Bridge issues short-lived
// (~1 min) signed tokens, so we fetch one per request rather than caching it — the server
// verifies the signature and reads the shop from the token itself. This is what actually
// authenticates the request; a client-supplied `?shop=` value would be trivially spoofable
// by anyone, since nothing about it is cryptographically tied to a real Shopify session.
API.interceptors.request.use(async (config) => {
  try {
    if (window.shopify?.idToken) {
      const token = await window.shopify.idToken();
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch (err) {
    console.error('[BundleBoost] Failed to get Shopify session token:', err);
  }
  return config;
});

export default API;
