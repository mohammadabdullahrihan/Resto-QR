import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '../../src/i18n/index.js';
import { ToastViewport, useToastStore } from '../../src/components/ui/index.js';
import { useAuthStore } from '../../src/stores/authStore.js';

/**
 * Render a screen the way the app does: fresh React Query cache (no retries, so errors show at once),
 * a router at `route`, the toast outlet, and optionally a signed-in user.
 *   renderScreen(<Page />, { path: '/staff/waiter/orders/:id', route: '/staff/waiter/orders/o1', user: { role: 'waiter' } })
 */
export function renderScreen(ui, { route = '/', path = '*', user, language = 'bn' } = {}) {
  localStorage.setItem('lang', language);
  useToastStore.getState().clear();
  if (user) useAuthStore.setState({ user: { id: 'u1', name: 'Test', ...user }, accessToken: 'test-token', status: 'authenticated', limited: null });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path={path} element={ui} />
        </Routes>
        <ToastViewport />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...utils, client };
}

const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * Fake the network. `routes` maps "METHOD /path" (query string ignored, `:id` style wildcards allowed)
 * to a body, a [status, body] pair, or a function (url, init, body) => body | [status, body] | Promise.
 * Unmatched requests fail the test loudly. Returns the fetch mock; `calls('POST /orders')` lists the bodies sent.
 */
export function mockApi(routes) {
  const table = Object.entries(routes).map(([k, v]) => {
    const [method, p] = k.split(' ');
    return { method, re: new RegExp(`^${p.replace(/:[A-Za-z]+/g, '[^/]+')}$`), handler: v, key: k };
  });
  const seen = [];
  const fn = vi.fn(async (input, init = {}) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    const hit = table.find((r) => r.method === method && r.re.test(path));
    if (!hit) throw new Error(`mockApi: unexpected ${method} ${path}`);
    const body = init.body ? JSON.parse(init.body) : undefined;
    seen.push({ key: hit.key, method, path, query: Object.fromEntries(url.searchParams), body });
    const out = typeof hit.handler === 'function' ? await hit.handler(url, init, body) : hit.handler;
    return Array.isArray(out) ? json(out[0], out[1]) : json(200, out);
  });
  fn.calls = (key) => seen.filter((s) => s.key === key);
  globalThis.fetch = fn;
  return fn;
}

export const apiError = (status, code, details) => [status, { error: { code, message: code, ...(details && { details }) } }];
