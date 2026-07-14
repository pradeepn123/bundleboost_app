import React from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';

function storageGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
const shop = storageGet('bb_shop') || new URLSearchParams(window.location.search).get('shop') || '';
const href = (path) => shop ? `${path}?shop=${shop}` : path;

// <ui-nav-menu> is a web component registered by the Shopify App Bridge CDN
// script in index.html. It communicates with the Shopify admin frame and
// renders the navigation items in the LEFT SIDEBAR under the app name.
// React treats any hyphenated tag as a custom element — no import needed.
const UiNavMenu = 'ui-nav-menu';

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();

  // Keep ?shop= in the URL for App Bridge to stay connected on every route
  React.useEffect(() => {
    if (shop && !new URLSearchParams(window.location.search).get('shop')) {
      window.history.replaceState(null, '', `${location.pathname}?shop=${shop}`);
    }
  }, [location.pathname]);

  // Client-side navigate (no full reload) while still providing a real href
  // so App Bridge can read the route label from the <a> tag
  const go = (path) => (e) => {
    e.preventDefault();
    navigate(href(path));
  };

  return (
    <>
      {/*
        The Shopify admin reads nav items from <ui-nav-menu> and renders them
        in its own sidebar — this element itself is invisible inside our iframe.
        rel="home" marks the first/default item.
      */}
      <UiNavMenu>
        <a href={href('/')}            rel="home" onClick={go('/')}>Dashboard</a>
        <a href={href('/bundles')}                onClick={go('/bundles')}>Bundles</a>
        <a href={href('/bundles/new')}            onClick={go('/bundles/new')}>Create Bundle</a>
        <a href={href('/pricing')}                onClick={go('/pricing')}>Pricing</a>
        <a href={href('/analytics')}              onClick={go('/analytics')}>Analytics</a>
        <a href={href('/customization')}          onClick={go('/customization')}>Customization</a>
      </UiNavMenu>

      <div style={{ minHeight: '100vh', backgroundColor: '#f6f6f7' }}>
        <Outlet />
      </div>
    </>
  );
}
