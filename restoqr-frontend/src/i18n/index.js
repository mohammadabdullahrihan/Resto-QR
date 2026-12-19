import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// One JSON file per area under locales/<lng>/ (common, errors, customer, waiter, …). They merge
// into a single namespace, so a key like waiter.inbox.title works everywhere and agents never edit the
// same file. tests/i18n.test.js enforces identical keys in bn and en and no key defined twice.
const files = import.meta.glob('./locales/*/*.json', { eager: true, import: 'default' });

function merge(into, from) {
  for (const [k, v] of Object.entries(from)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) merge((into[k] ??= {}), v);
    else into[k] = v;
  }
  return into;
}

const resources = { bn: { translation: {} }, en: { translation: {} } };
for (const [path, json] of Object.entries(files)) merge(resources[path.split('/')[2]].translation, json);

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
