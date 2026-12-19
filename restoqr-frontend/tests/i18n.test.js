import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// P3-05: Bangla is the source, English mirrors it. These checks make "I forgot the English string"
// and "I typed text straight into JSX" fail in CI instead of reaching a customer.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '../src');
const LOCALES = path.join(SRC, 'i18n/locales');

const read = (lng) =>
  Object.fromEntries(
    fs.readdirSync(path.join(LOCALES, lng)).filter((f) => f.endsWith('.json')).map((f) => [f, JSON.parse(fs.readFileSync(path.join(LOCALES, lng, f), 'utf8'))]),
  );
const flat = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));
const bn = read('bn');
const en = read('en');

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(jsx?)$/.test(e.name) ? [p] : [];
  });
const sources = walk(SRC).map((p) => ({ rel: path.relative(SRC, p), text: fs.readFileSync(p, 'utf8') }));

describe('locale files', () => {
  test('bn and en have the same files', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(bn).sort());
  });

  test.each(Object.keys(bn))('%s: identical keys in bn and en, no empty values', (file) => {
    const a = flat(bn[file]);
    const b = flat(en[file] ?? {});
    expect(b.map(([k]) => k).sort()).toEqual(a.map(([k]) => k).sort());
    expect([...a, ...b].filter(([, v]) => typeof v !== 'string' || v.trim() === '').map(([k]) => k)).toEqual([]);
  });

  test('no key is defined in two files (agents each own their file)', () => {
    const seen = new Map();
    const dupes = [];
    for (const [file, obj] of Object.entries(bn)) for (const [k] of flat(obj)) (seen.has(k) ? dupes.push(`${k} in ${seen.get(k)} and ${file}`) : seen.set(k, file));
    expect(dupes).toEqual([]);
  });

  test('{{placeholders}} match between languages', () => {
    const ph = (s) => (s.match(/{{\s*\w+\s*}}/g) ?? []).map((x) => x.replace(/\s/g, '')).sort().join();
    const enMap = Object.fromEntries(Object.values(en).flatMap((o) => flat(o)));
    const bad = Object.values(bn).flatMap((o) => flat(o)).filter(([k, v]) => enMap[k] !== undefined && ph(v) !== ph(enMap[k])).map(([k]) => k);
    expect(bad).toEqual([]);
  });
});

describe('translation keys used in code', () => {
  const known = new Set(Object.values(bn).flatMap((o) => flat(o)).map(([k]) => k));
  // `pending_one` / `pending_other` are plural forms of the key `pending`.
  const has = (key) => known.has(key) || known.has(`${key}_one`) || known.has(`${key}_other`) || [...known].some((k) => k.startsWith(`${key}.`));

  test('every literal t("…") key exists in bn', () => {
    const missing = sources.flatMap(({ rel, text }) =>
      [...text.matchAll(/(?<![\w.])t\(\s*['"]([A-Za-z][\w.]*)['"]/g)].map((m) => m[1]).filter((k) => !has(k)).map((k) => `${rel}: ${k}`),
    );
    expect(missing).toEqual([]);
  });
});

describe('no hard-coded UI text', () => {
  const features = sources.filter((s) => /^(features|components)\//.test(s.rel) && s.rel.endsWith('.jsx'));
  const stripped = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/=>|&&|\|\|/g, ' ');
  const WORDS = /[A-Za-z\u0980-\u09FF]{2,}/;

  test('JSX text children come from t()', () => {
    const hits = features.flatMap(({ rel, text }) =>
      [...stripped(text).matchAll(/>([^<>{}=;()`]+)</g)].map((m) => m[1].trim()).filter((s) => WORDS.test(s)).map((s) => `${rel}: "${s.slice(0, 50)}"`),
    );
    expect(hits).toEqual([]);
  });

  test('user-facing attributes come from t()', () => {
    const hits = features.flatMap(({ rel, text }) =>
      [...stripped(text).matchAll(/\b(aria-label|placeholder|title|alt|label|aria-description)="([^"{]*)"/g)].filter((m) => WORDS.test(m[2])).map((m) => `${rel}: ${m[1]}="${m[2]}"`),
    );
    expect(hits).toEqual([]);
  });
});
