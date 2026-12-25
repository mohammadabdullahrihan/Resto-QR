import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { configure } from '@testing-library/react';

// Under load (parallel files, a cold first import) the 1 s default is too tight; a real failure still reports.
configure({ asyncUtilTimeout: 5000 });

// Screens are tested with every area's strings in both languages (the app loads the active language per area).
import { loadEverything } from '../src/i18n/index.js';
await loadEverything();

// jsdom has no IntersectionObserver. Scroll-triggered motion (whileInView) would never fire, and its content would stay at its
// hidden starting state; this stand-in reports every watched element as visible straight away.
if (typeof globalThis.IntersectionObserver === 'undefined') {
  globalThis.IntersectionObserver = class {
    constructor(callback) {
      this.callback = callback;
    }
    observe(target) {
      this.callback([{ isIntersecting: true, intersectionRatio: 1, target }], this);
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  };
}
