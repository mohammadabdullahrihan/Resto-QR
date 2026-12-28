// `npm run check:contrast`: recomputes the WCAG contrast of every text/background pair that the
// UI spec (docs/03 §2) relies on, straight from the tokens in src/index.css, for light and dark.
// Fails (exit 1) if any pair is below its minimum, so a palette edit cannot silently break AA.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/index.css'), 'utf8');

function block(selectorRe) {
  const m = css.match(new RegExp(`${selectorRe}\\s*\\{([^}]*)\\}`));
  const vars = {};
  for (const [, k, v] of (m?.[1] ?? '').matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) vars[k] = v;
  return vars;
}
const light = { ...block(':root') };
const dark = { ...light, ...block("\\[data-theme='dark'\\]") };

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const TEXT = 4.5;
const UI = 3;
const surfaces = ['bg', 'surface'];
const statuses = ['placed', 'confirmed', 'preparing', 'ready', 'served', 'paid', 'rejected', 'cancelled'];

function pairs(theme, name) {
  const out = [];
  const add = (fg, bg, min, why) => out.push({ theme: name, fg, bg, min, why, a: theme[fg], b: theme[bg] });
  for (const bg of [...surfaces, 'surface-2']) add('text', bg, TEXT, 'body text');
  for (const bg of [...surfaces, 'surface-2']) add('text-2', bg, TEXT, 'secondary text');
  // text-3 holds on bg, the page glow, surface, surface-2 and brand-soft (03 §2.2); NOT on brand-soft-2 (icon tiles, no captions).
  for (const bg of [...surfaces, 'surface-2', 'bg-glow', 'brand-soft']) add('text-3', bg, TEXT, 'captions/placeholders');
  // The page glow sits behind everything near the top; tinted cards and icon tiles hold text too.
  for (const fg of ['text', 'text-2']) for (const bg of ['bg-glow', 'brand-soft', 'brand-soft-2']) add(fg, bg, TEXT, `${fg} on ${bg}`);
  for (const bg of ['brand-soft', 'brand-soft-2']) add('brand-soft-fg', bg, TEXT, 'brand tint text');
  add('brand-soft-fg', 'surface', TEXT, 'brand tint text on card');
  add('primary', 'brand-soft', TEXT, 'link/primary text on a tinted card');
  // Brand gradient + its hover: text on every stop (the gradient never leaves the range between two stops).
  for (const stop of ['brand-from', 'brand-to', 'brand-from-hover', 'brand-to-hover']) add('primary-text', stop, TEXT, `text on gradient stop ${stop}`);
  add('primary-text', 'primary', TEXT, 'text on filled primary');
  for (const bg of surfaces) add('primary', bg, TEXT, 'links / primary text');
  add('danger-contrast', 'danger', TEXT, 'text on filled danger');
  for (const bg of surfaces) {
    add('border-strong', bg, UI, 'input edges');
    add('focus', bg, UI, 'focus ring');
  }
  for (const k of ['success', 'warning', 'danger', 'info']) {
    add(k, `${k}-bg`, TEXT, `${k} text on its tint`);
    for (const bg of surfaces) add(k, bg, TEXT, `${k} text on page`);
  }
  // Payment wallet themes (D68): text on the wallet fill, ink on its wash and on the card, the fill as a UI edge on the page and the wash.
  for (const w of ['bkash', 'nagad']) {
    add(`${w}-fg`, w, TEXT, `text on the ${w} fill`);
    add(`${w}-ink`, `${w}-soft`, TEXT, `${w} ink on its wash`);
    for (const bg of surfaces) {
      add(`${w}-ink`, bg, TEXT, `${w} ink on the card`);
      add(w, bg, UI, `${w} ring/edge on the card`);
    }
    add(w, `${w}-soft`, UI, `${w} ring on its wash`);
    add('text', `${w}-soft`, TEXT, `body text on the ${w} wash`);
    add('text-2', `${w}-soft`, TEXT, `secondary text on the ${w} wash`);
  }
  for (const s of statuses) add(`status-${s}-fg`, `status-${s}-bg`, TEXT, `status chip ${s}`);
  return out;
}

const board = [
  ...['timer-ok', 'timer-warn', 'timer-late', 'on-board'].map((fg) => ({ theme: 'kds', fg, bg: 'kds-board', min: TEXT })),
  ...['on-board', 'timer-ok', 'timer-warn', 'timer-late'].map((fg) => ({ theme: 'kds', fg, bg: 'kds-ticket', min: TEXT })),
  ...['on-board', 'timer-ok', 'timer-warn', 'timer-late'].map((fg) => ({ theme: 'kds', fg, bg: 'kds-ticket-2', min: TEXT })),
  ...['on-board', 'timer-ok', 'timer-warn', 'timer-late'].map((fg) => ({ theme: 'kds', fg, bg: 'kds-glow', min: TEXT })),
  { theme: 'kds', fg: 'kds-note-fg', bg: 'kds-ticket', min: TEXT },
  { theme: 'kds', fg: 'kds-edge', bg: 'kds-board', min: 1 }, // decorative hairline (ticket edge), only has to exist
  { theme: 'kds', fg: 'kds-note-fg', bg: 'kds-note-bg', min: TEXT },
].map((p) => ({ ...p, a: dark[p.fg], b: dark[p.bg] }));

const all = [...pairs(light, 'light'), ...pairs(dark, 'dark'), ...board];
const rows = all.map((p) => ({ ...p, r: p.a && p.b ? ratio(p.a, p.b) : NaN }));
const bad = rows.filter((r) => !(r.r >= r.min));

if (process.argv.includes('--table')) for (const r of rows) console.log(`${r.theme.padEnd(5)} ${r.fg.padEnd(22)} on ${r.bg.padEnd(14)} ${Number.isNaN(r.r) ? 'MISSING' : r.r.toFixed(2).padStart(6)}  (min ${r.min})`);
if (bad.length) {
  for (const r of bad) console.error(`FAIL ${r.theme}: ${r.fg} on ${r.bg} = ${Number.isNaN(r.r) ? 'token missing' : r.r.toFixed(2)} (needs ${r.min})`);
  process.exit(1);
}
console.log(`contrast OK: ${rows.length} pairs checked (light, dark, kitchen board)`);
