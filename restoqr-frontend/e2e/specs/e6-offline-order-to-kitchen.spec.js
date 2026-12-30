// P4-19 / E6: a waiter takes an order with no connection; it waits on the device, is delivered when the connection returns,
// and shows on the kitchen board exactly once (the outbox keeps one idempotency key per order, so repeated sync triggers
// cannot create a copy).
import { expect, test } from '@playwright/test';
import { pinActor, takeManualOrder } from '../lib/actors.js';
import { tr } from '../lib/i18n.js';
import { resetData } from '../lib/stack.js';

test.beforeEach(resetData);

test('E6: an order taken offline is synced and appears once on the kitchen board', async ({ browser }) => {
  const kitchen = (await pinActor(browser, 'kitchen')).page;
  await expect(kitchen.getByText(tr('kitchen.empty'))).toBeVisible();

  const { context, page: waiter } = await pinActor(browser, 'waiter');
  await waiter.getByRole('link', { name: tr('waiter.nav.newOrder') }).first().click(); // caches tables + menu on this device
  await expect(waiter.getByRole('button', { name: /সাদা ভাত/ })).toBeVisible();
  await waiter.getByRole('link', { name: tr('waiter.nav.inbox'), exact: true }).click();

  // No connection: the order is queued, the kitchen hears nothing.
  await context.setOffline(true);
  await takeManualOrder(waiter, '4', [['সাদা ভাত', 2], ['আলু ভর্তা', 1]]);
  await expect(waiter.getByText(tr('offline.pending', { count: 1 }))).toBeVisible();
  await expect(kitchen.getByText(tr('kitchen.empty'))).toBeVisible();

  // Connection back: it is delivered, and the queue is empty.
  await context.setOffline(false);
  await expect(waiter.getByText(tr('offline.pending', { count: 1 }))).toHaveCount(0);
  const first = kitchen.getByRole('article', { name: tr('kitchen.ticket', { orderNo: 1 }) });
  await expect(first).toBeVisible();
  await expect(first).toContainText(tr('kitchen.table', { label: '4' }));
  await expect(first).toContainText('সাদা ভাত');
  await expect(first).toContainText('আলু ভর্তা');

  // More sync triggers (the browser says "online" again, twice) must not copy it.
  for (let i = 0; i < 2; i += 1) await waiter.evaluate(() => window.dispatchEvent(new Event('online')));

  // Proof there is no copy: the next order gets number 2 (a duplicate of #1 would have taken it), and the board holds exactly two tickets.
  await takeManualOrder(waiter, '4', [['লাচ্ছি', 1]]);
  const second = kitchen.getByRole('article', { name: tr('kitchen.ticket', { orderNo: 2 }) });
  await expect(second).toBeVisible();
  await expect(kitchen.getByRole('article')).toHaveCount(2);
  await expect(kitchen.getByRole('article', { name: tr('kitchen.ticket', { orderNo: 1 }) })).toHaveCount(1);
});
