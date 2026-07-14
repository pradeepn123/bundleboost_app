import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

// Signal to the diagnostic that React mounted successfully
document.getElementById('bb-loading')?.remove();

// Register service worker that adds ngrok-skip-browser-warning header to every request.
// This bypasses the ngrok interstitial in Shopify admin iframes (where cookies don't work).
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
