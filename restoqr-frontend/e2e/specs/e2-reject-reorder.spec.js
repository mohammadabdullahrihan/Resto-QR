// P4-15 / E2: the waiter rejects an order with a reason; the customer sees why, orders again with one tap, and the
// waiter confirms the new order.
import { expect, test } from '@playwright/test';
import { addToCart, customerActor, pinActor, sendOrder } from '../lib/actors.js';
import { tr } from '../lib/i18n.js';
import { resetData, tableLink } from '../lib/stack.js';

test.beforeEach(resetData);

test('E2: waiter rejects with a reason, customer sees it and orders again, waiter confirms the new order', async ({ browser }) => {
  const note = 'আজ লাচ্ছি আর নেই';
  const customer = await customerActor(browser, await tableLink('2'));
  await addToCart(customer.page, 'লাচ্ছি', { qty: 2 });
  const first = await sendOrder(customer.page);

  // The waiter rejects it: a reason is required, the note is optional.
  const waiter = await pinActor(browser, 'waiter');
  const card = waiter.page.getByRole('link', { name: new RegExp(tr('waiter.order.table', { label: '2' })) });
  await card.click();
  await waiter.page.getByRole('button', { name: tr('waiter.review.reject') }).click();
  const dialog = waiter.page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: tr('waiter.reject.submit') })).toBeDisabled(); // no reason yet
  await dialog.getByText(tr('waiter.reject.reasons.out_of_stock')).click();
  await dialog.getByLabel(tr('waiter.reject.note')).fill(note);
  await dialog.getByRole('button', { name: tr('waiter.reject.submit') }).click();
  await expect(waiter.page.getByText(tr('waiter.review.rejected', { no: first })).first()).toBeVisible();
  await expect(waiter.page.getByText(tr('waiter.inbox.emptyNew'))).toBeVisible();

  // The customer's page flips by itself and says why.
  const { page } = customer;
  await expect(page.getByRole('status').filter({ hasText: tr('customer.order.headline.rejected') })).toBeVisible();
  await expect(page.getByText(tr('customer.order.rejectedTitle'))).toBeVisible();
  await expect(page.getByText(tr('customer.order.reason.out_of_stock'))).toBeVisible();
  await expect(page.getByText(note)).toBeVisible();

  // One tap puts the same dishes back in the cart; sending creates a NEW order.
  await page.getByRole('button', { name: tr('customer.order.orderAgain') }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByText('লাচ্ছি')).toBeVisible();
  await page.getByRole('button', { name: tr('customer.cart.send') }).click();
  await expect(page).toHaveURL(/\/order\//);
  const second = Number((await page.getByRole('heading', { level: 1 }).textContent()).replace(/\D/g, ''));
  expect(second).toBe(first + 1);
  await expect(page.getByRole('status').filter({ hasText: tr('customer.order.headline.placed') })).toBeVisible();

  // The waiter confirms the new one; the customer sees it go to the kitchen.
  await card.click();
  await expect(waiter.page.getByText(tr('waiter.order.no', { no: second }))).toBeVisible();
  await waiter.page.getByRole('button', { name: tr('waiter.review.confirm') }).click();
  await expect(waiter.page.getByText(tr('waiter.review.confirmed', { no: second })).first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: tr('customer.order.headline.confirmed') })).toBeVisible();
});
