// P4-14 / E1: the whole life of an order. Customer scans the table QR and orders; the waiter edits one line and confirms;
// the kitchen starts and finishes it; the waiter serves; the cashier opens the bill and takes cash.
import { expect, test } from '@playwright/test';
import { addToCart, customerActor, emailActor, pinActor, sendOrder } from '../lib/actors.js';
import { tr, taka } from '../lib/i18n.js';
import { resetData, tableLink } from '../lib/stack.js';
import { computeTotals } from '../../src/lib/pricing.js';

test.beforeEach(resetData);

test('E1: customer orders, waiter edits and confirms, kitchen cooks, waiter serves, cashier takes cash', async ({ browser }) => {
  // Demo restaurant: VAT 5 %, service charge 5 %. The waiter will raise the egg from 1 to 2, so the final bill is 2 rice + 2 egg.
  const final = computeTotals(
    [
      { unitPrice: 3000, qty: 2 }, // সাদা ভাত
      { unitPrice: 4000, qty: 2 }, // ডিম ভাজি
    ],
    5,
    5,
  );
  expect(final.total).toBe(15400);

  // --- the customer scans table 1 and orders -------------------------------------------------------------------
  const customer = await customerActor(browser, await tableLink('1'));
  await expect(customer.page.getByText(tr('customer.table', { label: '1' }))).toBeVisible();
  await addToCart(customer.page, 'সাদা ভাত', { qty: 2 });
  await addToCart(customer.page, 'ডিম ভাজি');
  const orderNo = await sendOrder(customer.page);
  await expect(customer.page.getByRole('status').filter({ hasText: tr('customer.order.headline.placed') })).toBeVisible();

  // --- the waiter sees it, edits one line, confirms ------------------------------------------------------------
  const waiter = await pinActor(browser, 'waiter');
  await expect(waiter.page.getByRole('link', { name: new RegExp(tr('waiter.order.table', { label: '1' })) })).toBeVisible(); // arrives live
  await waiter.page.getByRole('link', { name: new RegExp(tr('waiter.order.table', { label: '1' })) }).click();
  await expect(waiter.page.getByRole('heading', { level: 1 })).toHaveText(tr('waiter.order.table', { label: '1' }));
  await waiter.page.getByRole('group', { name: tr('waiter.review.qtyOf', { name: 'ডিম ভাজি' }) }).getByRole('button', { name: tr('common.increase') }).click();
  await expect(waiter.page.getByText(tr('waiter.review.estimate'))).toBeVisible();
  await waiter.page.getByRole('button', { name: tr('waiter.review.confirm') }).click();
  await expect(waiter.page.getByText(tr('waiter.review.confirmed', { no: orderNo }))).toBeVisible();

  // The customer's tracking page follows by itself (socket), with the edited line and the server's totals.
  await expect(customer.page.getByRole('status').filter({ hasText: tr('customer.order.headline.confirmed') })).toBeVisible();
  await expect(customer.page.getByText('2×')).toHaveCount(2);
  await expect(customer.page.getByRole('definition').filter({ hasText: taka(final.total) })).toBeVisible();

  // --- the kitchen cooks it -----------------------------------------------------------------------------------------
  const kitchen = await pinActor(browser, 'kitchen');
  const ticket = kitchen.page.getByRole('article', { name: tr('kitchen.ticket', { orderNo }) });
  await expect(ticket).toBeVisible();
  await expect(ticket.getByText('ডিম ভাজি')).toBeVisible();
  await ticket.getByRole('button', { name: tr('kitchen.startAria', { orderNo }) }).click();
  await expect(customer.page.getByRole('status').filter({ hasText: tr('customer.order.headline.preparing') })).toBeVisible();
  await ticket.getByRole('button', { name: tr('kitchen.readyAria', { orderNo }) }).click();
  await expect(customer.page.getByRole('status').filter({ hasText: tr('customer.order.headline.ready') })).toBeVisible();

  // --- the waiter serves it -----------------------------------------------------------------------------------------
  await waiter.page.getByRole('tab', { name: tr('waiter.inbox.tabs.ongoing') }).click();
  await waiter.page.getByRole('button', { name: tr('waiter.actions.serve') }).click();
  await expect(waiter.page.getByText(tr('waiter.actions.served', { no: orderNo }))).toBeVisible();
  await expect(customer.page.getByRole('status').filter({ hasText: tr('customer.order.headline.served') })).toBeVisible();

  // --- the cashier opens the bill and takes cash -----------------------------------------------------------------
  const cashier = await emailActor(browser, 'cashier');
  await cashier.page.getByRole('link', { name: new RegExp(tr('cashier.list.table', { label: '1' })) }).click();
  const totals = cashier.page.getByRole('region', { name: tr('cashier.bill.totals') });
  await expect(totals).toContainText(taka(final.subtotal));
  await expect(totals).toContainText(`${tr('cashier.bill.vat', { percent: 5 })}${taka(final.vat)}`);
  await expect(totals).toContainText(`${tr('cashier.bill.service', { percent: 5 })}${taka(final.serviceCharge)}`);
  await expect(totals).toContainText(`${tr('common.total')}${taka(final.total)}`);
  await cashier.page.getByRole('button', { name: tr('cashier.pay.exact') }).click();
  await cashier.page.getByRole('button', { name: tr('cashier.pay.submit') }).click();
  await expect(cashier.page.getByText(tr('cashier.pay.success')).first()).toBeVisible();
  await expect(cashier.page.getByRole('link', { name: tr('cashier.pay.done') })).toBeVisible(); // the table session closed with the payment

  // --- final states, seen from every side ---------------------------------------------------------------------
  await expect(customer.page.getByRole('status').filter({ hasText: tr('customer.order.headline.paid') })).toBeVisible();
  await cashier.page.getByRole('link', { name: tr('cashier.pay.done') }).click();
  await expect(cashier.page.getByText(tr('cashier.list.empty'))).toBeVisible(); // nothing left to bill
  await expect(kitchen.page.getByRole('article', { name: tr('kitchen.ticket', { orderNo }) })).toHaveCount(0);
});
