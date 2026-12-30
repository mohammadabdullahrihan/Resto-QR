// P4-13: the service worker and the offline shell. A browser that has loaded the app once keeps working with no network:
// the shell opens, the customer sees the cached menu but cannot send, and a waiter's manual order is queued on the device
// (badge, queue list), survives a reload, and is delivered once when the connection comes back.
import { expect, test } from '@playwright/test';
import { addToCart, customerActor, pinActor, takeManualOrder, withServiceWorker } from '../lib/actors.js';
import { tr } from '../lib/i18n.js';
import { resetData, tableLink } from '../lib/stack.js';

test.beforeEach(resetData);

test('offline: the shell opens, the customer sees the cached menu but cannot order', async ({ browser }) => {
  const { context, page } = await customerActor(browser, await tableLink('1'));
  await expect(page.getByRole('button', { name: /সাদা ভাত/ })).toBeVisible();
  await withServiceWorker(page); // second load: now the worker controls the page and caches the menu
  await expect(page.getByRole('button', { name: /সাদা ভাত/ })).toBeVisible();
  await addToCart(page, 'লাচ্ছি'); // something to send, put in the cart while online

  // The worker kept the QR entry (menu) but never the table session token inside it.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const cache = await caches.open('menu-json');
        const keys = await cache.keys();
        if (!keys.length) return null;
        const body = await (await cache.match(keys[0])).json();
        return { dishes: body.menu.categories.length, hasToken: 'sessionToken' in body };
      }),
    )
    .toEqual({ dishes: 3, hasToken: false });

  await context.setOffline(true);
  await page.reload(); // a fresh navigation with no network: only the worker can answer it
  await expect(page.getByText(tr('customer.table', { label: '1' }))).toBeVisible(); // the app shell
  await expect(page.getByRole('button', { name: /সাদা ভাত/ })).toBeVisible(); // the cached menu
  await expect(page.getByText(tr('customer.menu.offline'))).toBeVisible();
  // The network really is down for everything that is not answered by the worker.
  expect(await page.evaluate(() => fetch('/api/v1/health').then(() => 'reached', () => 'down'))).toBe('down');

  // A dish cannot be added while offline, and what is already in the cart cannot be sent.
  await page.getByRole('button', { name: /বোরহানি/ }).click();
  await expect(page.getByText(tr('customer.item.cannotOrder'))).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^${tr('customer.item.add')}`) })).toBeDisabled();
  await page.getByRole('button', { name: tr('common.close') }).first().click();
  await page.getByRole('link', { name: new RegExp(tr('customer.menu.viewCart')) }).click();
  await expect(page.getByText(tr('customer.menu.offline'))).toBeVisible();
  await expect(page.getByRole('button', { name: tr('customer.cart.send') })).toBeDisabled();

  // Back online the same page can send (the banner goes, the button is live again).
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: tr('customer.cart.send') })).toBeEnabled();
  await expect(page.getByText(tr('customer.menu.offline'))).toHaveCount(0);
});

test('offline: a waiter order is queued on the device and syncs once when the connection returns', async ({ browser }) => {
  const { context, page } = await pinActor(browser, 'waiter');
  await page.getByRole('link', { name: tr('waiter.nav.newOrder') }).first().click(); // loads tables + menu: they are cached on the device
  await expect(page.getByRole('button', { name: /সাদা ভাত/ })).toBeVisible();
  await page.getByRole('link', { name: tr('waiter.nav.inbox'), exact: true }).click();
  await withServiceWorker(page);
  await expect(page.getByRole('link', { name: tr('waiter.nav.newOrder') }).first()).toBeVisible(); // signed in again after the reload: only now cut the line

  await context.setOffline(true);
  await expect(page.getByText(tr('offline.offline'), { exact: true })).toBeVisible();
  await takeManualOrder(page, '3', [['সাদা ভাত', 2], ['ডিম ভাজি', 1]]);
  await expect(page.getByText(tr('waiter.manual.queued')).first()).toBeVisible();

  // The badge and the queue list show it; moving around the offline app does not lose it.
  await expect(page.getByText(tr('offline.pending', { count: 1 }))).toBeVisible();
  await expect(page.getByText(tr('waiter.queue.orderRow', { table: tr('waiter.order.table', { label: '3' }), count: 3 }))).toBeVisible();
  await expect(page.getByText(tr('waiter.queue.waiting'), { exact: true })).toBeVisible();
  await page.getByRole('link', { name: tr('waiter.nav.tables') }).click();
  await page.getByRole('link', { name: tr('waiter.nav.inbox'), exact: true }).click();
  await expect(page.getByText(tr('offline.pending', { count: 1 }))).toBeVisible();

  // Connection back: the order is sent, the badge and the queue go away, and the order is on the floor exactly once.
  await context.setOffline(false);
  await expect(page.getByText(tr('offline.pending', { count: 1 }))).toHaveCount(0);
  await expect(page.getByText(tr('waiter.queue.waiting'), { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: tr('waiter.inbox.tabs.ongoing') }).click();
  await expect(page.getByRole('link', { name: new RegExp(tr('waiter.order.table', { label: '3' })) })).toHaveCount(1);
});

test('offline: the staff app shell opens with no network; a cold start offline shows the login screen (no session is invented)', async ({ browser }) => {
  const { context, page } = await pinActor(browser, 'waiter');
  await withServiceWorker(page);
  await expect(page.getByRole('link', { name: tr('waiter.nav.newOrder') }).first()).toBeVisible();
  await context.setOffline(true);
  await page.reload(); // cold start: the worker serves the shell, the refresh cookie cannot be used without the server
  await expect(page.getByRole('heading', { name: tr('auth.signIn') })).toBeVisible(); // the login card's h1 (the brand name is now a logo row, not a heading)
  await expect(page.getByRole('button', { name: tr('auth.submit') })).toBeVisible();
  await context.setOffline(false);
});
