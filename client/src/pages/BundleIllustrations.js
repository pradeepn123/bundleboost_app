import React from 'react';

// ── Shared tokens ─────────────────────────────────────────────────────────────
const TEAL = '#0d9488';
const RED  = '#dc2626';
const GRAY = '#d1d5db';
const FONT = '-apple-system,BlinkMacSystemFont,sans-serif';

// ── Clothing silhouettes ──────────────────────────────────────────────────────
// Each is defined in its own (0,0) coordinate space.
// Wrap in <g transform="translate(x,y)"> to position inside an SVG.

const SilShirt = () => (
  <path
    d="M7,0 C7,2 5,2.5 3,1.5 L0,0.5 L0,7 L3,7 L3,22 L17,22 L17,7 L20,7 L20,0.5 L17,1.5 C15,2.5 13,2 13,0 C12,2 8,2 7,0Z"
    fill="none" stroke={TEAL} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"
  />
);

const SilShorts = () => (
  <>
    <path
      d="M0,0 L0,11 L4.5,15 L9,8.5 L13.5,15 L18,11 L18,0Z"
      fill="none" stroke={TEAL} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"
    />
    <line x1="0" y1="3.5" x2="18" y2="3.5" stroke={TEAL} strokeWidth="1.4"/>
  </>
);

const SilSock = () => (
  <path
    d="M4,0 L14,0 L14,11 L18,15 L18,20 L0,20 L0,12 L4,12Z"
    fill="none" stroke={TEAL} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"
  />
);

const SilShoe = () => (
  <>
    <path
      d="M0,9 L3,4.5 L7,4.5 L8,3 L13,3 L18,5.5 L22,6.5 L22,9Z"
      fill="none" stroke={TEAL} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"
    />
    <path
      d="M0,9 L22,9 L22,12 L0,12Z"
      fill="none" stroke={TEAL} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"
    />
  </>
);

// ── Shared SVG primitives ─────────────────────────────────────────────────────

// White product box at (0,0) — place inside <g transform="translate(x,y)">
const PBox = ({ w = 42, h = 56, dash }) => (
  <rect
    x={0} y={0} width={w} height={h} rx="7"
    fill="white" stroke={TEAL} strokeWidth="1.5"
    strokeDasharray={dash ? '5 3' : undefined}
  />
);

// Coloured text label
const ILbl = ({ x, y, text, color }) => (
  <text x={x} y={y} fontSize="8.5" fontWeight="700"
    fill={color || RED} fontFamily={FONT}>{text}</text>
);

// ── Illustration: Fixed Bundle ────────────────────────────────────────────────
// 4 product boxes (shirt · shorts · sock · shoe) with "Buy All → Save 20%" header
export function IlFixed() {
  const items = [
    { Sil: SilShirt,  tx: 11, ty: 17 },
    { Sil: SilShorts, tx: 12, ty: 20 },
    { Sil: SilSock,   tx: 12, ty: 18 },
    { Sil: SilShoe,   tx: 10, ty: 22 },
  ];
  return (
    <svg viewBox="0 0 224 82" className="illo-svg">
      <ILbl x={4} y={13} text="Buy All"/>
      <line x1={40} y1={9.5} x2={178} y2={9.5}
        stroke={GRAY} strokeWidth="1" strokeDasharray="4 3"/>
      <ILbl x={180} y={13} text="Save 20%"/>
      {items.map(({ Sil, tx, ty }, i) => (
        <g key={i} transform={`translate(${4 + i * 50}, 18)`}>
          <PBox/>
          <g transform={`translate(${tx},${ty})`}><Sil/></g>
        </g>
      ))}
    </svg>
  );
}

// ── Illustration: Volume Discounts ────────────────────────────────────────────
// 3 tiers (×2 · ×3 · ×4) each in its own box with save% label
export function IlVolume() {
  const tiers = [
    { qty: 2, label: 'Save 10%', bx: 4   },
    { qty: 3, label: 'Save 15%', bx: 82  },
    { qty: 4, label: 'Save 20%', bx: 160 },
  ];
  const bw = 58, bh = 62;
  return (
    <svg viewBox="0 0 224 90" className="illo-svg">
      {tiers.map(({ qty, label, bx }) => (
        <g key={qty}>
          <text
            x={bx + bw / 2} y={13}
            textAnchor="middle" fontSize="8.5" fontWeight="700"
            fill={RED} fontFamily={FONT}
          >{label}</text>
          <rect x={bx} y={18} width={bw} height={bh} rx="8"
            fill="white" stroke={TEAL} strokeWidth="1.5"/>
          <g transform={`translate(${bx + 19}, ${18 + 20})`}><SilShirt/></g>
          <text
            x={bx + bw / 2} y={18 + bh + 10}
            textAnchor="middle" fontSize="9" fontWeight="700"
            fill={TEAL} fontFamily={FONT}
          >×{qty}</text>
        </g>
      ))}
    </svg>
  );
}

// ── Illustration: Buy X Get Y (BOGO) ─────────────────────────────────────────
// Solid "Buy X" box + dashed "Get Y FREE" box
export function IlBogo() {
  return (
    <svg viewBox="0 0 224 82" className="illo-svg">
      <g transform="translate(22,8)">
        <PBox w={72} h={64}/>
        <g transform="translate(26,21)"><SilShirt/></g>
      </g>
      <ILbl x={46} y={78} text="Buy X"/>

      <text x={107} y={44} textAnchor="middle"
        fontSize="22" fontWeight="300" fill={GRAY} fontFamily={FONT}>+</text>

      <g transform="translate(122,8)">
        <PBox w={72} h={64} dash/>
        <g transform="translate(26,21)"><SilShirt/></g>
      </g>
      <ILbl x={136} y={78} text="Get Y FREE"/>
    </svg>
  );
}

// ── Illustration: Mix & Match ─────────────────────────────────────────────────
// 3×2 grid — top row selected (teal border + green check), bottom row available
export function IlMixMatch() {
  const s = 0.38;
  const bw = 46, bh = 28, gap = 6;
  const mx = (224 - (3 * bw + 2 * gap)) / 2;
  const my = 8;
  const items = [
    { Sil: SilShirt,  W: 20, H: 22, chosen: true  },
    { Sil: SilShorts, W: 18, H: 15, chosen: true  },
    { Sil: SilSock,   W: 18, H: 20, chosen: true  },
    { Sil: SilShoe,   W: 22, H: 12, chosen: false },
    { Sil: SilShirt,  W: 20, H: 22, chosen: false },
    { Sil: SilShorts, W: 18, H: 15, chosen: false },
  ];
  return (
    <svg viewBox="0 0 224 90" className="illo-svg">
      {items.map(({ Sil, W, H, chosen }, i) => {
        const col = i % 3, row = Math.floor(i / 3);
        const bx = mx + col * (bw + gap);
        const by = my + row * (bh + gap);
        const cx = bx + (bw - s * W) / 2;
        const cy = by + (bh - s * H) / 2;
        return (
          <g key={i}>
            <rect
              x={bx} y={by} width={bw} height={bh} rx="6"
              fill={chosen ? 'white' : '#f6f6f7'}
              stroke={chosen ? TEAL : GRAY}
              strokeWidth={chosen ? 1.5 : 1.2}
            />
            {chosen && (
              <circle cx={bx + bw - 7} cy={by + 7} r="4" fill="#10b981"/>
            )}
            <g transform={`translate(${cx},${cy}) scale(${s})`}><Sil/></g>
          </g>
        );
      })}
      <ILbl
        x={mx} y={my + 2 * (bh + gap) + bh + 14}
        text="Choose any 3 → Save 20%"
      />
    </svg>
  );
}

// ── Illustration: Frequently Bought Together ──────────────────────────────────
// Two linked product boxes (solid + dashed)
export function IlFbt() {
  return (
    <svg viewBox="0 0 224 82" className="illo-svg">
      <g transform="translate(16,11)">
        <PBox w={68} h={60}/>
        <g transform="translate(24,19)"><SilShirt/></g>
      </g>
      <text x={98} y={46} textAnchor="middle"
        fontSize="18" fontWeight="300" fill={GRAY} fontFamily={FONT}>+</text>
      <g transform="translate(104,11)">
        <PBox w={68} h={60} dash/>
        <g transform="translate(23,22)"><SilShorts/></g>
      </g>
      <ILbl x={30} y={78} text="Frequently bought together"/>
    </svg>
  );
}

// ── Bundle type registry ──────────────────────────────────────────────────────
export const BUNDLE_TYPES = [
  {
    id:           'fixed',
    Illustration: IlFixed,
    name:         'Fixed Bundle',
    desc:         'Group specific products into a bundle and sell them together at a discount.',
  },
  {
    id:           'volume',
    Illustration: IlVolume,
    name:         'Volume Discounts',
    desc:         'Offer tiered discounts based on quantity. Reward customers the more they buy.',
  },
  {
    id:           'bogo',
    Illustration: IlBogo,
    name:         'Buy X Get Y',
    desc:         'Buy a set quantity and get additional items free or at a reduced price.',
  },
  {
    id:           'mix_match',
    Illustration: IlMixMatch,
    name:         'Mix & Match',
    desc:         'Let customers pick any items from a collection to complete a bundle deal.',
  },
  {
    id:           'fbt',
    Illustration: IlFbt,
    name:         'Frequently Bought Together',
    desc:         'AI-powered suggestions for products customers often buy alongside each other.',
    aiIcon:       true,
    comingSoon:   true,
  },
];
