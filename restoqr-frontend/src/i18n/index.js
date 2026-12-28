import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// One JSON file per area under locales/<lng>/ (common, errors, shell, customer, waiter, …). They merge into
// a single namespace, so a key like waiter.inbox.title works everywhere and areas never edit the same file.
// tests/i18n.test.js enforces identical keys in bn and en and no key defined twice.
//
// Nothing is bundled into the entry: the shared files (CORE) and each area's strings are fetched, for the ACTIVE
// language only, before the screens that need them render (main.jsx awaits i18nReady; components/Area.jsx awaits
// loadAreas). Switching language goes through setLanguage(), which fetches the other language first. So a customer
// never downloads admin/kitchen text, nor the language they are not reading.
const CORE = ['common', 'errors', 'shell'];
const STAFF_ERRORS = 'staffErrors';
const PUBLIC = new Set([...CORE, 'customer', 'marketing', 'chat']);
const bundles = import.meta.glob('./locales/*/*.json', { import: 'default' });
const LANGS = ['bn', 'en'];

const saved = localStorage.getItem('lang');
const initial = saved === 'en' ? 'en' : 'bn'; // Bangla is the default

i18n.use(initReactI18next).init({
  resources: {},
  lng: initial,
  fallbackLng: 'bn',
  partialBundledLanguages: true,
  interpolation: { escapeValue: false }, // React already escapes
});

const activeLangs = new Set([initial]); // languages whose strings are (being) kept loaded
const wantedAreas = new Set(CORE); // every area requested so far (so a language switch can catch up)
const requests = new Map(); // `${area}:${lng}` → promise
const done = new Set();

function fetchBundle(area, lng) {
  const key = `${area}:${lng}`;
  if (!requests.has(key)) {
    const load = bundles[`./locales/${lng}/${area}.json`];
    if (!load) throw new Error(`no locale file for area "${area}" (${lng})`);
    requests.set(
      key,
      load()
        .then((json) => {
          i18n.addResourceBundle(lng, 'translation', json, true, true);
          done.add(key);
        })
        .catch((err) => {
          requests.delete(key); // a failed fetch (flaky network, stale chunk after a deploy) must be retryable
          throw err;
        }),
    );
  }
  return requests.get(key);
}

/** True once every named area is usable in every active language (core areas included). Lets screens skip Suspense. */
export const areasLoaded = (...names) => names.every((n) => [...activeLangs].every((l) => done.has(`${n}:${l}`)));

/** Fetch (once) and register the strings of one or more areas for the active language(s). */
export function loadAreas(...inNames) {
  // The error messages only staff and sign-in screens can show live in "staffErrors" (merged into the same `errors.*` keys), so
  // the customer's first load does not carry them; any area that is not public brings them along.
  const names = inNames.some((n) => !PUBLIC.has(n)) ? [...new Set([...inNames, STAFF_ERRORS])] : inNames;
  names.forEach((n) => wantedAreas.add(n));
  return Promise.all(names.flatMap((n) => [...activeLangs].map((l) => fetchBundle(n, l))));
}

/** Resolves when the shared strings of the active language are registered; main.jsx waits for it before rendering. */
export const i18nReady = loadAreas(...CORE);

/** Switch language: fetch everything already requested for it first, so the screen never flashes raw keys. */
export async function setLanguage(lng) {
  try {
    await Promise.all([...wantedAreas].map((n) => fetchBundle(n, lng)));
  } catch {
    return false; // stay in the current language; the caller tells the user
  }
  activeLangs.add(lng); // only once its strings exist, so a failed switch never leaves areas "not loaded"
  await i18n.changeLanguage(lng);
  return true;
}

/** Tests: register every area in every language, synchronously usable afterwards. */
export async function loadEverything() {
  LANGS.forEach((l) => activeLangs.add(l));
  const names = new Set(Object.keys(bundles).map((p) => p.split('/').pop().replace('.json', '')));
  await loadAreas(...names);
}

i18n.on('languageChanged', (lng) => {
  localStorage.setItem('lang', lng);
  document.documentElement.lang = lng;
});
document.documentElement.lang = i18n.language;

export default i18n;
