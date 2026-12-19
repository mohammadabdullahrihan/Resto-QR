import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// One JSON file per area under locales/<lng>/ (common, errors, shell, customer, waiter, …). They merge into
// a single namespace, so a key like waiter.inbox.title works everywhere and areas never edit the same file.
// tests/i18n.test.js enforces identical keys in bn and en and no key defined twice.
//
// Only the shared files below ship in the first bundle. An area's strings are fetched when its screens load
// (components/Area.jsx → loadAreas), so a customer never downloads admin or kitchen text.
const CORE = ['common', 'errors', 'shell'];
const core = import.meta.glob('./locales/*/{common,errors,shell}.json', { eager: true, import: 'default' });
const lazyBundles = import.meta.glob(['./locales/*/*.json', '!./locales/*/{common,errors,shell}.json'], { import: 'default' });

function merge(into, from) {
  for (const [k, v] of Object.entries(from)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) merge((into[k] ??= {}), v);
    else into[k] = v;
  }
  return into;
}

const resources = { bn: { translation: {} }, en: { translation: {} } };
for (const [path, json] of Object.entries(core)) merge(resources[path.split('/')[2]].translation, json);

const loading = new Map();
const loaded = new Set();
/** True once every named area's strings are registered (core areas always are). Lets screens render without suspending. */
export const areasLoaded = (...names) => names.every((n) => CORE.includes(n) || loaded.has(n));
/** Fetch (once) and register the strings of one or more areas, both languages. Resolves when they are usable. */
export function loadAreas(...names) {
  return Promise.all(
    names
      .filter((n) => !CORE.includes(n))
      .map((name) => {
        if (!loading.has(name)) {
          loading.set(
            name,
            Promise.all(
              ['bn', 'en'].map(async (lng) => {
                const load = lazyBundles[`./locales/${lng}/${name}.json`];
                if (!load) throw new Error(`no locale file for area "${name}"`);
                i18n.addResourceBundle(lng, 'translation', await load(), true, true);
              }),
            ).then(() => loaded.add(name)),
          );
        }
        return loading.get(name);
      }),
  );
}

const saved = localStorage.getItem('lang');

i18n.use(initReactI18next).init({
  resources,
  lng: saved === 'en' ? 'en' : 'bn', // Bangla is the default
  fallbackLng: 'bn',
  interpolation: { escapeValue: false }, // React already escapes
});

i18n.on('languageChanged', (lng) => {
  localStorage.setItem('lang', lng);
  document.documentElement.lang = lng;
});
document.documentElement.lang = i18n.language;

export default i18n;
