import { useState, useEffect } from 'react';
import axios from 'axios';

const SYMBOLS = {
  USD: '$',  EUR: '€',  GBP: '£',  INR: '₹',  CAD: 'CA$',
  AUD: 'A$', JPY: '¥',  CNY: '¥',  CHF: 'CHF', MXN: 'MX$',
  BRL: 'R$', KRW: '₩',  SGD: 'S$', HKD: 'HK$', NZD: 'NZ$',
  NOK: 'kr', SEK: 'kr', DKK: 'kr', ZAR: 'R',   AED: 'AED',
};

function storageGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
const shop = new URLSearchParams(window.location.search).get('shop') || storageGet('bb_shop');

const API = axios.create({ baseURL: '/', withCredentials: true });
API.interceptors.request.use((config) => {
  if (shop) config.params = { ...config.params, shop };
  return config;
});

// Cache so we only fetch once per page load
let _cached = null;

export function useCurrency() {
  const [symbol, setSymbol] = useState(_cached || '$');

  useEffect(() => {
    if (_cached) { setSymbol(_cached); return; }
    API.get('/api/shop/settings')
      .then((res) => {
        const code = res.data.currency || 'USD';
        const sym = SYMBOLS[code] || code;
        _cached = sym;
        setSymbol(sym);
      })
      .catch(() => setSymbol('$'));
  }, []);

  return symbol;
}
