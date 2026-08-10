import { useState, useEffect } from 'react';
import API from '../api/shopifyClient';

const SYMBOLS = {
  USD: '$',  EUR: '€',  GBP: '£',  INR: '₹',  CAD: 'CA$',
  AUD: 'A$', JPY: '¥',  CNY: '¥',  CHF: 'CHF', MXN: 'MX$',
  BRL: 'R$', KRW: '₩',  SGD: 'S$', HKD: 'HK$', NZD: 'NZ$',
  NOK: 'kr', SEK: 'kr', DKK: 'kr', ZAR: 'R',   AED: 'AED',
};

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
