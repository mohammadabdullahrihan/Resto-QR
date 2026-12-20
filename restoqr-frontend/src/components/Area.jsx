import { use } from 'react';
import { areasLoaded, loadAreas } from '../i18n/index.js';

const cache = new Map();

// The promise for an area set, kept after it settles. A component that suspended through `use()` must hand React the
// same thenable again on the retry (a different one logs "suspended by an uncached promise", and skipping `use()`
// logs "did not call use() when it finished"), so once a set has been requested every render goes through it; an
// already-settled promise returns at once. A failed load is dropped so the next render retries it.
const request = (key, names) => {
  if (!cache.has(key)) {
    cache.set(
      key,
      loadAreas(...names).catch((err) => {
        cache.delete(key);
        throw err;
      }),
    );
  }
  return cache.get(key);
};

/**
 * Loads an area's translation files before rendering its screens (suspends meanwhile, so it must sit
 * inside the route's Suspense: `page()` provides one). `name` is one area or a list:
 *   page(<Area name="customer"><CustomerMenu /></Area>)
 */
export default function Area({ name, children }) {
  const names = [].concat(name);
  const key = names.join('+');
  if (!cache.has(key) && areasLoaded(...names)) return children; // nothing to wait for, never suspends
  use(request(key, names));
  return children;
}
