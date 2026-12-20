import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { configure } from '@testing-library/react';

// Under load (parallel files, a cold first import) the 1 s default is too tight; a real failure still reports.
configure({ asyncUtilTimeout: 5000 });

// Screens are tested with every area's strings in both languages (the app loads the active language per area).
import { loadEverything } from '../src/i18n/index.js';
await loadEverything();
