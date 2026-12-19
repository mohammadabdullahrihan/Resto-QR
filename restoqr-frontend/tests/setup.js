import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// Screens are tested with every area's strings in both languages (the app loads the active language per area).
import { loadEverything } from '../src/i18n/index.js';
await loadEverything();
