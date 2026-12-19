import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// Screens are tested with every area's strings available (the app loads them per area; see components/Area.jsx).
import { loadAreas } from '../src/i18n/index.js';
const areas = Object.keys(import.meta.glob('../src/i18n/locales/bn/*.json')).map((p) => p.split('/').pop().replace('.json', ''));
await loadAreas(...areas);
