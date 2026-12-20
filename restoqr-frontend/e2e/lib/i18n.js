// The Bangla UI strings, read from the app's own locale files, so specs never hard-code copy: when a label changes, the
// spec follows it. `tr('waiter.review.confirm')`, `tr('kitchen.ticket', { orderNo: 1 })`, plurals by key suffix.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/i18n/locales/bn');
// Deep merge: one area may be split over several files (customer.json + customerOrder.json both hold `customer.*` keys).
const merge = (into, from) => {
  for (const [k, v] of Object.entries(from)) into[k] = v && typeof v === 'object' ? merge(into[k] ?? {}, v) : v;
  return into;
};
const tree = {};
for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.json'))) merge(tree, JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')));

const plural = new Intl.PluralRules('bn');
const walk = (key) => key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), tree);

export function tr(key, vars = {}) {
  let text = walk(key);
  if (text === undefined && typeof vars.count === 'number') text = walk(`${key}_${plural.select(vars.count)}`);
  if (typeof text !== 'string') throw new Error(`e2e: no Bangla string for "${key}"`);
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name) => String(vars[name] ?? ''));
}

/** Western digits like the app prints them (03 §4); useful for money regexes. */
export const taka = (paisa) => {
  const whole = Math.floor(paisa / 100);
  const rest = paisa % 100;
  const digits = whole >= 10_000 ? String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : String(whole);
  return `৳${digits}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
};

/** A RegExp that matches `text` literally (labels such as "দাম (টাকা)" contain regex characters). */
export const literal = (text, flags) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
