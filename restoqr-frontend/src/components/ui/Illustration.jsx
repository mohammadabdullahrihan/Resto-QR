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
  // An empty shopping bag with a smile: the empty cart.
  basket: (
    <>
      <path d="M64 54v-8a16 16 0 0 1 32 0v8" className="fill-none stroke-primary-hover" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="80" cy="103" rx="38" ry="4" className="fill-primary-hover" />
      <rect x="44" y="52" width="72" height="50" rx="8" className="fill-primary" />
      <path d="M102 52h6a8 8 0 0 1 8 8v34a8 8 0 0 1-8 8h-6z" className="fill-primary-hover" />
      <path d="M44 62h72v-2a8 8 0 0 0-8-8H52a8 8 0 0 0-8 8z" className="fill-brand-soft-2" />
      <circle cx="68" cy="78" r="2.5" className="fill-primary-text" />
      <circle cx="88" cy="78" r="2.5" className="fill-primary-text" />
      <path d="M70 88q9 7 18 0" className="fill-none stroke-primary-text" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  // A plate with a red cross: the order could not be taken, or was cancelled.
  sorry: (
    <>
      <path d="M32 54v34M28 54v10a4 4 0 0 0 8 0V54M132 54v34M128 54c0 14 8 14 8 14" className="fill-none stroke-primary opacity-60" strokeWidth="2.5" strokeLinecap="round" />
      <ellipse cx="80" cy="76" rx="44" ry="13" className="fill-primary-hover" />
      <ellipse cx="80" cy="71" rx="44" ry="13" className="fill-surface" />
      <ellipse cx="80" cy="71" rx="30" ry="8" className="fill-brand-soft-2" />
      <circle cx="104" cy="42" r="15" className="fill-danger-bg stroke-danger" strokeWidth="3" />
      <path d="M98 36l12 12M110 36L98 48" className="fill-none stroke-danger" strokeWidth="3.5" strokeLinecap="round" />
    </>
  ),
  // A QR code with a question mark: a QR that does not work.
  qr: (
    <>
      <rect x="52" y="24" width="56" height="56" rx="8" className="fill-primary-hover" />
      <rect x="48" y="20" width="56" height="56" rx="8" className="fill-surface" />
      <rect x="55" y="27" width="16" height="16" rx="3" className="fill-primary" />
      <rect x="81" y="27" width="16" height="16" rx="3" className="fill-primary" />
      <rect x="55" y="53" width="16" height="16" rx="3" className="fill-primary" />
      <rect x="59" y="31" width="8" height="8" rx="1.5" className="fill-surface" />
      <rect x="85" y="31" width="8" height="8" rx="1.5" className="fill-surface" />
      <rect x="59" y="57" width="8" height="8" rx="1.5" className="fill-surface" />
      <path d="M78 55h6v6h-6zM90 62h6v6h-6zM78 67h6v4h-6z" className="fill-primary-hover" />
      <circle cx="110" cy="72" r="15" className="fill-primary-hover" />
      <circle cx="108" cy="70" r="15" className="fill-primary" />
      <path d="M102.5 66a5.5 5.5 0 1 1 8 5c-1.5 1-2.5 2-2.5 3.5M108 80v.5" className="fill-none stroke-primary-text" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  // A padlock: password and sign-in screens.
  lock: (
    <>
      <path d="M62 56V46a18 18 0 0 1 36 0v10" className="fill-none stroke-primary-hover" strokeWidth="7" strokeLinecap="round" />
      <rect x="53" y="55" width="60" height="46" rx="9" className="fill-primary-hover" />
      <rect x="50" y="52" width="60" height="46" rx="9" className="fill-primary" />
      <path d="M110 61a9 9 0 0 0-9-9h-1v46h1a9 9 0 0 0 9-9z" className="fill-primary-hover" />
      <circle cx="80" cy="71" r="6" className="fill-primary-text" />
      <path d="M80 75v10" className="fill-none stroke-primary-text" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  // A shield with a tick: two-factor sign-in.
  shield: (
    <>
      <path d="M83 22l32 10v26c0 22-14 36-32 44-18-8-32-22-32-44V32z" className="fill-primary-hover" />
      <path d="M80 18l32 10v26c0 22-14 36-32 44-18-8-32-22-32-44V28z" className="fill-primary" />
      <path d="M80 18l32 10v26c0 22-14 36-32 44z" className="fill-primary-hover" />
      <path d="M65 56l11 11 19-21" className="fill-none stroke-primary-text" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
};

/** `name`: plate | receipt | bell | chart | search | table | basket | sorry | qr | lock | shield. Pass as `<EmptyState illustration={<Illustration name="receipt" />} />`. */
export default function Illustration({ name = 'plate', className }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 160 120" width="160" height="120" className={cx('h-auto max-w-full', className)}>
      {BASE}
      <g className="ill-float">{SCENES[name] ?? SCENES.plate}</g>
    </svg>
  );
}
