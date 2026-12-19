import { use } from 'react';
import { areasLoaded, loadAreas } from '../i18n/index.js';

const cache = new Map();
const request = (key, names) => {
  if (!cache.has(key)) cache.set(key, loadAreas(...names));
  return cache.get(key);
};

/**
 * Loads an area's translation files before rendering its screens (suspends meanwhile, so it must sit
 * inside the route's Suspense: `page()` provides one). `name` is one area or a list:
 *   page(<Area name="customer"><CustomerMenu /></Area>)
 */
export default function Area({ name, children }) {
  const names = [].concat(name);
  if (areasLoaded(...names)) return children;
  use(request(names.join('+'), names));
  return children;
}
