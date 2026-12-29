import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// public/guest-init.js (D99) runs before the app on a guest's page: it keeps the browser's install offer and points the page at the
// guest manifest. The staff app must never get either.
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public');
const script = fs.readFileSync(path.join(PUBLIC, 'guest-init.js'), 'utf8');
const run = () => new Function(script)();

// The script adds window listeners; take them off again after each test so one run cannot answer another run's events.
const added = [];
const realAdd = window.addEventListener.bind(window);
const realAddDoc = document.addEventListener.bind(document);
beforeEach(() => {
  delete window.rqInstall;
  document.head.innerHTML = '<link rel="manifest" href="/manifest.webmanifest">';
  window.addEventListener = (type, fn, ...rest) => (added.push(['w', type, fn]), realAdd(type, fn, ...rest));
  document.addEventListener = (type, fn, ...rest) => (added.push(['d', type, fn]), realAddDoc(type, fn, ...rest));
});
afterEach(() => {
  window.addEventListener = realAdd;
  document.addEventListener = realAddDoc;
  for (const [where, type, fn] of added.splice(0)) (where === 'w' ? window : document).removeEventListener(type, fn);
});

describe('guest-init.js', () => {
  test('on a guest address it keeps the install offer and swaps in the guest manifest', () => {
    window.history.pushState({}, '', '/r/scan');
    run();
    const e = new Event('beforeinstallprompt', { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(window.rqInstall).toBe(e);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(document.querySelector('link[rel="manifest"]').getAttribute('href')).toBe('/guest.webmanifest');
  });

  test('anywhere else (staff, public site) it does nothing', () => {
    window.history.pushState({}, '', '/login');
    run();
    const e = new Event('beforeinstallprompt', { cancelable: true });
    window.dispatchEvent(e);
    expect(window.rqInstall).toBeUndefined();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(document.querySelector('link[rel="manifest"]').getAttribute('href')).toBe('/manifest.webmanifest');
  });
});

describe('guest.webmanifest', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'guest.webmanifest'), 'utf8'));

  test('opens the scanner, stays inside /r/, and is a different app from the staff one', () => {
    expect(manifest.start_url).toBe('/r/scan');
    expect(manifest.scope).toBe('/r/');
    expect(manifest.start_url.startsWith(manifest.scope)).toBe(true);
    expect(manifest.id).not.toBe('/');
    expect(manifest.display).toBe('standalone');
  });

  test('every icon file it names exists', () => {
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of manifest.icons) expect(fs.existsSync(path.join(PUBLIC, icon.src))).toBe(true);
  });
});
