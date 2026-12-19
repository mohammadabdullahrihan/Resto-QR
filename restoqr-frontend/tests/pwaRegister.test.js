import { configure, waitFor } from '@testing-library/react';
import { useToastStore } from '../src/components/ui/index.js';

configure({ asyncUtilTimeout: 5000 });

// Registration only happens in production builds; fake the vite-plugin-pwa helper and the production flag.
const updateSW = vi.fn();
let options;
vi.mock('virtual:pwa-register', () => ({
  registerSW: (opts) => {
    options = opts;
    return updateSW;
  },
}));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('PROD', true);
  updateSW.mockClear();
  options = undefined;
  useToastStore.getState().clear();
  Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true });
});
afterEach(() => {
  vi.unstubAllEnvs();
  delete navigator.serviceWorker;
});

test('registers the worker and shows a persistent "new version" prompt whose button applies the update', async () => {
  const { initPwa, usePwaStore } = await import('../src/lib/pwa.js');
  initPwa();
  await waitFor(() => expect(options).toBeDefined());
  expect(options.immediate).toBe(true);

  await options.onNeedRefresh();
  const { toasts } = (await import('../src/components/ui/index.js')).useToastStore.getState();
  expect(usePwaStore.getState().updateReady).toBe(true);
  expect(toasts).toHaveLength(1);
  expect(toasts[0].message).toBe('অ্যাপের নতুন সংস্করণ এসেছে');
  expect(toasts[0].action.label).toBe('আপডেট করুন');
  expect(updateSW).not.toHaveBeenCalled(); // nothing happens until the user chooses

  toasts[0].action.onClick();
  expect(updateSW).toHaveBeenCalledWith(true);
});

test('does nothing about the worker without serviceWorker support or outside production', async () => {
  delete navigator.serviceWorker;
  let mod = await import('../src/lib/pwa.js');
  mod.initPwa();
  await new Promise((r) => setTimeout(r, 20));
  expect(options).toBeUndefined();

  vi.resetModules();
  vi.stubEnv('PROD', false);
  Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true });
  mod = await import('../src/lib/pwa.js');
  mod.initPwa();
  await new Promise((r) => setTimeout(r, 20));
  expect(options).toBeUndefined();
});

test('initPwa is idempotent', async () => {
  const { initPwa } = await import('../src/lib/pwa.js');
  initPwa();
  initPwa();
  await waitFor(() => expect(options).toBeDefined());
  const first = options;
  initPwa();
  await new Promise((r) => setTimeout(r, 20));
  expect(options).toBe(first);
});
