import { cx } from './cx.js';

// Small inline SVG scenes for empty states. Colours are token classes (fill-*/stroke-*), so they follow light/dark; no files,
// no network. Every scene sits on the same soft circle and ground shadow and is decorative (aria-hidden).
const BASE = (
  <>
    <circle cx="80" cy="56" r="48" className="fill-brand-soft" />
    <ellipse cx="80" cy="106" rx="52" ry="7" className="fill-brand-soft-2" />
  </>
);

const SCENES = {
  // A steaming bowl: menus, food, "nothing on the menu yet".
  plate: (
    <>
      <path d="M62 34c-5 6 5 10 0 17M80 28c-5 6 5 10 0 17M98 34c-5 6 5 10 0 17" className="fill-none stroke-primary opacity-60" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M42 62h76c0 22-15 38-38 38S42 84 42 62z" className="fill-surface stroke-primary" strokeWidth="2.5" strokeLinejoin="round" />
      <rect x="36" y="56" width="88" height="9" rx="4.5" className="fill-primary" />
      <rect x="62" y="98" width="36" height="6" rx="3" className="fill-primary" />
      <circle cx="68" cy="76" r="3" className="fill-brand-soft-2" />
      <circle cx="82" cy="82" r="3" className="fill-brand-soft-2" />
      <circle cx="96" cy="74" r="3" className="fill-brand-soft-2" />
    </>
  ),
  // A bill with a paid stamp: cashier, refunds, payments.
  receipt: (
    <>
      <path d="M52 16h56a4 4 0 0 1 4 4v76l-8-6-8 6-8-6-8 6-8-6-8 6-8-6-4 3V20a4 4 0 0 1 4-4z" className="fill-surface stroke-primary" strokeWidth="2.5" strokeLinejoin="round" />
      <rect x="62" y="30" width="36" height="5" rx="2.5" className="fill-brand-soft-2" />
      <rect x="62" y="44" width="36" height="5" rx="2.5" className="fill-brand-soft-2" />
      <rect x="62" y="58" width="22" height="5" rx="2.5" className="fill-brand-soft-2" />
      <circle cx="98" cy="76" r="12" className="fill-primary" />
      <path d="M92 76l4 4 7-8" className="fill-none stroke-primary-text" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // A service bell: calls, waiter inbox.
  bell: (
    <>
      <path d="M32 54l-9-4M36 38l-7-6M128 54l9-4M124 38l7-6" className="fill-none stroke-primary opacity-60" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M50 78a30 30 0 0 1 60 0z" className="fill-surface stroke-primary" strokeWidth="2.5" strokeLinejoin="round" />
      <rect x="42" y="78" width="76" height="9" rx="4.5" className="fill-primary" />
      <circle cx="80" cy="42" r="5" className="fill-primary" />
      <rect x="77" y="44" width="6" height="8" className="fill-primary" />
      <rect x="62" y="90" width="36" height="6" rx="3" className="fill-brand-soft-2" />
    </>
  ),
  // Bars: reports, dashboards.
  chart: (
    <>
      <rect x="38" y="70" width="18" height="30" rx="4" className="fill-brand-soft-2 stroke-primary" strokeWidth="2" />
      <rect x="62" y="54" width="18" height="46" rx="4" className="fill-brand-soft-2 stroke-primary" strokeWidth="2" />
      <rect x="86" y="62" width="18" height="38" rx="4" className="fill-brand-soft-2 stroke-primary" strokeWidth="2" />
      <rect x="110" y="40" width="18" height="60" rx="4" className="fill-primary" />
      <path d="M30 100h108" className="stroke-border-strong" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  // A magnifier: no search results, filters that match nothing.
  search: (
    <>
      <circle cx="72" cy="54" r="26" className="fill-surface stroke-primary" strokeWidth="5" />
      <path d="M92 74l22 22" className="stroke-primary" strokeWidth="9" strokeLinecap="round" />
      <path d="M62 50a12 12 0 0 1 10-8" className="fill-none stroke-brand-soft-2" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  // A round table with two chairs: tables, seating.
  table: (
    <>
      <rect x="26" y="60" width="18" height="26" rx="6" className="fill-brand-soft-2 stroke-primary" strokeWidth="2" />
      <rect x="116" y="60" width="18" height="26" rx="6" className="fill-brand-soft-2 stroke-primary" strokeWidth="2" />
      <rect x="77" y="68" width="6" height="30" className="fill-primary" />
      <rect x="62" y="96" width="36" height="6" rx="3" className="fill-primary" />
      <ellipse cx="80" cy="62" rx="42" ry="12" className="fill-surface stroke-primary" strokeWidth="2.5" />
      <ellipse cx="80" cy="60" rx="12" ry="3.5" className="fill-brand-soft-2" />
    </>
  ),
};

/** `name`: plate | receipt | bell | chart | search | table. Pass as `<EmptyState illustration={<Illustration name="receipt" />} />`. */
export default function Illustration({ name = 'plate', className }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 160 120" width="160" height="120" className={cx('h-auto max-w-full', className)}>
      {BASE}
      {SCENES[name] ?? SCENES.plate}
    </svg>
  );
}
