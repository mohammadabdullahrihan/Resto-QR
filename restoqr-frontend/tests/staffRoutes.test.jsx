import { describe, expect, test, vi } from 'vitest';
import { matchRoutes } from 'react-router-dom';

// The staff/admin/super trees are patched into the router on the first visit (app/routes.jsx), so a customer never
// downloads them. The risk is the catch-all: a deep link must reach the real screen, not the 404 page.
async function freshRouter(path) {
  window.history.pushState({}, '', path);
  const { router } = await import('../src/app/routes.jsx');
  return router;
}

describe('staff routes are patched in on demand', () => {
  test('a customer route never loads the staff tree', async () => {
    const router = await freshRouter('/r/demo/t/abc');
    const before = router.routes.length;
    expect(matchRoutes(router.routes, '/staff/waiter')?.at(-1)?.route.path).toBe('*'); // not known yet
    expect(router.routes).toHaveLength(before);
  });

  test.each(['/staff/waiter', '/staff/kitchen', '/staff/cashier', '/admin/menu', '/admin/reports', '/super'])(
    'opening %s reaches its screen, not the 404 page',
    async (path) => {
      const router = await freshRouter('/login');
      await router.navigate(path);
      const leaf = matchRoutes(router.routes, path)?.at(-1)?.route;
      expect(leaf).toBeTruthy();
      expect(leaf.path).not.toBe('*');
    },
  );

  test('a page load straight onto a staff URL (bookmark, refresh) is patched during initialisation', async () => {
    vi.resetModules();
    window.history.pushState({}, '', '/staff/waiter');
    const { router } = await import('../src/app/routes.jsx');
    await vi.waitFor(() => expect(router.state.initialized).toBe(true));
    const leaf = matchRoutes(router.routes, '/staff/waiter')?.at(-1)?.route;
    expect(leaf?.path).not.toBe('*');
  });
});
