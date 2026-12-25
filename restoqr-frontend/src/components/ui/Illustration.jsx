import { cx } from './cx.js';

// Small inline SVG scenes for empty states, drawn as flat-shaded 3D objects: three tone steps (top = surface, front = primary,
// side = primary-hover) give the extruded look with no gradients. Colours are token classes (fill-*/stroke-*), so they follow
// light/dark; no files, no network. Every scene sits on the same soft circle and ground shadow, floats a few pixels (CSS only,
// off under reduced motion) and is decorative (aria-hidden).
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
      <path d="M62 30c-5 6 5 10 0 16M80 24c-5 6 5 10 0 16M98 30c-5 6 5 10 0 16" className="fill-none stroke-primary opacity-60" strokeWidth="2.5" strokeLinecap="round" />
      <ellipse cx="80" cy="103" rx="20" ry="4" className="fill-primary-hover" />
      <path d="M38 62a42 11 0 0 0 84 0c0 26-16 40-42 40S38 88 38 62z" className="fill-primary" />
      <path d="M80 102c26 0 42-14 42-40a42 11 0 0 1-14 8c-2 18-12 30-28 32z" className="fill-primary-hover" />
      <ellipse cx="80" cy="62" rx="42" ry="11" className="fill-primary-hover" />
      <ellipse cx="80" cy="62" rx="36" ry="8" className="fill-brand-soft-2" />
      <circle cx="68" cy="61" r="4" className="fill-primary" />
      <circle cx="84" cy="64" r="4" className="fill-primary-hover" />
      <circle cx="96" cy="60" r="3" className="fill-primary" />
    </>
  ),
  // A bill with a paid stamp: cashier, refunds, payments.
  receipt: (
    <>
      <path d="M58 22h54v76l-7-5-7 5-7-5-7 5-7-5-7 5-7-5-5 4V28z" className="fill-primary-hover" />
      <path d="M52 16h56a4 4 0 0 1 4 4v74l-8-6-8 6-8-6-8 6-8-6-8 6-8-6-4 3V20a4 4 0 0 1 4-4z" className="fill-surface" />
      <path d="M108 16a4 4 0 0 1 4 4v74l-4-3z" className="fill-brand-soft-2" />
      <rect x="62" y="30" width="36" height="5" rx="2.5" className="fill-brand-soft-2" />
      <rect x="62" y="44" width="36" height="5" rx="2.5" className="fill-brand-soft-2" />
      <rect x="62" y="58" width="22" height="5" rx="2.5" className="fill-brand-soft-2" />
      <circle cx="100" cy="80" r="12" className="fill-primary-hover" />
      <circle cx="98" cy="77" r="12" className="fill-primary" />
      <path d="M92 77l4 4 7-8" className="fill-none stroke-primary-text" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // A service bell: calls, waiter inbox.
  bell: (
    <>
      <path d="M32 54l-9-4M36 38l-7-6M128 54l9-4M124 38l7-6" className="fill-none stroke-primary opacity-60" strokeWidth="2.5" strokeLinecap="round" />
      <ellipse cx="80" cy="90" rx="46" ry="9" className="fill-brand-soft-2" />
      <ellipse cx="80" cy="86" rx="42" ry="8" className="fill-primary-hover" />
      <path d="M50 80a30 30 0 0 1 60 0z" className="fill-primary" />
      <path d="M80 50a30 30 0 0 1 30 30H80z" className="fill-primary-hover" />
      <path d="M58 72a22 22 0 0 1 12-14" className="fill-none stroke-primary-text opacity-60" strokeWidth="3" strokeLinecap="round" />
      <rect x="76" y="42" width="8" height="9" className="fill-primary-hover" />
      <circle cx="80" cy="40" r="5" className="fill-primary" />
    </>
  ),
  // Isometric bars: reports, dashboards.
  chart: (
    <>
      <path d="M34 76h18v28H34zM60 60h18v44H60zM86 68h18v36H86z" className="fill-brand-soft-2" />
      <path d="M52 76l8-5v28l-8 5zM78 60l8-5v28l-8 5zM104 68l8-5v28l-8 5z" className="fill-primary-hover" />
      <path d="M34 76l8-5h18l-8 5zM60 60l8-5h18l-8 5zM86 68l8-5h18l-8 5z" className="fill-surface" />
      <path d="M112 44h18v60h-18z" className="fill-primary" />
      <path d="M130 44l8-5v60l-8 5z" className="fill-primary-hover" />
      <path d="M112 44l8-5h18l-8 5z" className="fill-brand-soft" />
      <path d="M28 106h118" className="stroke-border-strong" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  // A magnifier: no search results, filters that match nothing.
  search: (
    <>
      <path d="M94 76l22 22" className="stroke-primary-hover" strokeWidth="10" strokeLinecap="round" />
      <path d="M92 73l22 22" className="stroke-primary" strokeWidth="9" strokeLinecap="round" />
      <circle cx="75" cy="57" r="26" className="fill-primary-hover" />
      <circle cx="72" cy="54" r="26" className="fill-surface stroke-primary" strokeWidth="6" />
      <path d="M60 50a13 13 0 0 1 10-9" className="fill-none stroke-brand-soft-2" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  // A round table with two cube stools: tables, seating.
  table: (
    <>
      <path d="M26 66h18v20H26z" className="fill-brand-soft-2" />
      <path d="M44 66l7-4v20l-7 4z" className="fill-primary-hover" />
      <path d="M26 66l7-4h18l-7 4z" className="fill-surface" />
      <path d="M116 66h18v20h-18z" className="fill-brand-soft-2" />
      <path d="M134 66l7-4v20l-7 4z" className="fill-primary-hover" />
      <path d="M116 66l7-4h18l-7 4z" className="fill-surface" />
      <rect x="76" y="72" width="8" height="28" className="fill-primary" />
      <ellipse cx="80" cy="102" rx="20" ry="5" className="fill-primary-hover" />
      <ellipse cx="80" cy="68" rx="42" ry="12" className="fill-primary-hover" />
      <ellipse cx="80" cy="63" rx="42" ry="12" className="fill-surface" />
      <ellipse cx="80" cy="61" rx="12" ry="3.5" className="fill-brand-soft-2" />
    </>
  ),
};

/** `name`: plate | receipt | bell | chart | search | table. Pass as `<EmptyState illustration={<Illustration name="receipt" />} />`. */
export default function Illustration({ name = 'plate', className }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 160 120" width="160" height="120" className={cx('h-auto max-w-full', className)}>
      {BASE}
      <g className="ill-float">{SCENES[name] ?? SCENES.plate}</g>
    </svg>
  );
}
