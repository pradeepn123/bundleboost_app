import React from 'react';
import './App.css';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppProvider } from '@shopify/polaris';
import Pricing from './pages/Pricing';
import Analytics from './pages/Analytics';
import enTranslations from '@shopify/polaris/locales/en.json';
import '@shopify/polaris/build/esm/styles.css';

import Dashboard from './pages/Dashboard';
import BundleList from './pages/BundleList';
import BundleForm from './pages/BundleForm';
import Customization from './pages/Customization';
import Layout from './components/Layout';

// Persist host so App Bridge keeps working after sidebar-nav page reloads
const hostFromUrl = new URLSearchParams(window.location.search).get('host');
if (hostFromUrl) { try { localStorage.setItem('bb_host', hostFromUrl); } catch {} }

// App Bridge CDN is loaded in public/index.html before React mounts
// so <ui-nav-menu> web component is ready when the Layout renders.

// ── Error Boundary ─────────────────────────────────────────────────────────────
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('[BundleBoost] Render error:', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', minHeight: '100vh', background: '#f6f6f7',
          padding: 24, fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
        }}>
          <div style={{
            background: '#fff', border: '1px solid #ffd2cc', borderRadius: 12,
            padding: '32px 40px', maxWidth: 520, textAlign: 'center', boxShadow: '0 4px 16px rgba(0,0,0,.08)',
          }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>⚠️</div>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#202223', margin: '0 0 8px' }}>
              Something went wrong
            </h2>
            <p style={{ fontSize: 13, color: '#6d7175', margin: '0 0 20px', lineHeight: 1.6 }}>
              BundleBoost encountered an error. Please refresh the page.
            </p>
            <pre style={{
              background: '#fef0ee', border: '1px solid #ffd2cc', borderRadius: 6,
              padding: '10px 14px', fontSize: 11, color: '#d82c0d', textAlign: 'left',
              overflowX: 'auto', marginBottom: 20, maxHeight: 120, overflowY: 'auto',
            }}>
              {this.state.error.message}
            </pre>
            <button
              onClick={() => window.location.reload()}
              style={{
                background: '#008060', color: '#fff', border: 'none', borderRadius: 6,
                padding: '10px 24px', fontSize: 14, fontWeight: 600, cursor: 'pointer',
              }}
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider i18n={enTranslations}>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="pricing" element={<Pricing />} />
              <Route path="bundles" element={<BundleList />} />
              <Route path="bundles/new" element={<BundleForm />} />
              <Route path="bundles/:id/edit" element={<BundleForm />} />
              <Route path="analytics" element={<Analytics />} />
              <Route path="customization" element={<Customization />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
