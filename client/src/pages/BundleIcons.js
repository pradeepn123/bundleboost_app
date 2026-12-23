import React from 'react';
import './BundleForm.css';

export const IconHelpCircle = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none"
    stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="8" r="7"/>
    <path d="M6.3 6.2C6.3 5.2 7.05 4.4 8 4.4C8.95 4.4 9.7 5.2 9.7 6.2C9.7 7.1 9 7.6 8.3 8.1C8.1 8.3 8 8.5 8 8.8V9.2"/>
    <circle cx="8" cy="11.2" r="0.5" fill="currentColor" stroke="none"/>
  </svg>
);

export const IconBack = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" clipRule="evenodd"
      d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z"/>
  </svg>
);

export const IconChevron = ({ up }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none"
    className={`icon-chevron${up ? ' icon-chevron--up' : ''}`}>
    <path d="M5 7l5 5 5-5" stroke="#6d7175" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

export const IconSearch = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="#9ca3af">
    <path d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z"/>
  </svg>
);

export const IconPlus = () => (
  <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" clipRule="evenodd"
      d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z"/>
  </svg>
);

export const IconClose = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" clipRule="evenodd"
      d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"/>
  </svg>
);

export const IconTrash = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" clipRule="evenodd"
      d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z"/>
  </svg>
);

export const IconInfo = () => (
  <svg width="14" height="14" viewBox="0 0 20 20" fill="#c9cccf">
    <path fillRule="evenodd" clipRule="evenodd"
      d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"/>
  </svg>
);

export const IconSelect = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
    <path d="M5 8l5 5 5-5" stroke="#6d7175" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

export const IconBox = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#c9cccf" strokeWidth="1.5">
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
    <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
    <line x1="12" y1="22.08" x2="12" y2="12"/>
  </svg>
);

export const IconUndo = () => (
  <svg width="16" height="16" viewBox="0 0 18 18">
    <polygon className="ql-stroke" points="6 10 4 12 2 10 6 10"/>
    <path className="ql-stroke" d="M8.09,13.91A4.6,4.6,0,0,0,9,14,5,5,0,1,0,4,9"/>
  </svg>
);

export const IconRedo = () => (
  <svg width="16" height="16" viewBox="0 0 18 18">
    <polygon className="ql-stroke" points="12 10 14 12 16 10 12 10"/>
    <path className="ql-stroke" d="M9.91,13.91A4.6,4.6,0,0,1,9,14,5,5,0,1,1,14,9"/>
  </svg>
);

export const IconSparkle = () => (
  <svg width="13" height="13" viewBox="0 0 20 20" fill="currentColor">
    <path d="M8.5 2a.6.6 0 01.58.44l1.02 3.6a3.6 3.6 0 002.47 2.47l3.6 1.02a.6.6 0 010 1.16l-3.6 1.02a3.6 3.6 0 00-2.47 2.47l-1.02 3.6a.6.6 0 01-1.16 0l-1.02-3.6a3.6 3.6 0 00-2.47-2.47l-3.6-1.02a.6.6 0 010-1.16l3.6-1.02a3.6 3.6 0 002.47-2.47l1.02-3.6A.6.6 0 018.5 2z"/>
    <path d="M15.8 12.3a.45.45 0 01.44.33l.4 1.4a1.6 1.6 0 001.1 1.1l1.4.4a.45.45 0 010 .87l-1.4.4a1.6 1.6 0 00-1.1 1.1l-.4 1.4a.45.45 0 01-.87 0l-.4-1.4a1.6 1.6 0 00-1.1-1.1l-1.4-.4a.45.45 0 010-.87l1.4-.4a1.6 1.6 0 001.1-1.1l.4-1.4a.45.45 0 01.43-.33z"/>
  </svg>
);

export const IconDrag = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <circle cx="6" cy="3" r="1.3"/><circle cx="10" cy="3" r="1.3"/>
    <circle cx="6" cy="8" r="1.3"/><circle cx="10" cy="8" r="1.3"/>
    <circle cx="6" cy="13" r="1.3"/><circle cx="10" cy="13" r="1.3"/>
  </svg>
);

export const IconEdit = () => (
  <svg width="15" height="15" viewBox="0 0 20 20" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 3H4a1 1 0 00-1 1v12a1 1 0 001 1h12a1 1 0 001-1v-5"/>
    <path d="M15.5 2.5a1.8 1.8 0 012.5 2.5L10 13l-3.5.9.9-3.5 8.1-7.9z"/>
  </svg>
);

export const IconDesktop = () => (
  <svg width="15" height="15" viewBox="0 0 20 20" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="3.5" width="16" height="11" rx="1.5"/>
    <path d="M7 17.5h6M10 14.5v3"/>
  </svg>
);

export const IconMobile = () => (
  <svg width="15" height="15" viewBox="0 0 20 20" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="5.5" y="2" width="9" height="16" rx="1.8"/>
    <path d="M9 15.3h2"/>
  </svg>
);
