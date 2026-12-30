// P4-18 / E5: the kitchen marks a dish sold out through its "মেনুর আইটেম শেষ/আছে" dialog; a manager changes a price.
//   - Staff screens that are open follow at once (menu:updated, US-B3): the manager's menu list flips without a reload.
//   - A customer's menu is NOT live by design (docs/04 §6 and tests/sockets.test.js: customers get no menu:updated). The
//     customer learns at the latest when sending: the server answers ITEM_UNAVAILABLE with the exact line, the menu is
//     refreshed, and any later visit shows the new menu and price.
//   - Both changes are in the audit log (owner/manager screen).
import { expect, test } from '@playwright/test';
import { addToCart, customerActor, emailActor, pinActor } from '../lib/actors.js';
import { literal, tr, taka } from '../lib/i18n.js';
import { resetData, tableLink } from '../lib/stack.js';

test.beforeEach(resetData);

test('E5: kitchen sells a dish out, a manager changes a price, staff follow live, the customer is told at send, the audit log shows both', async ({ browser }) => {
  const customer = (await customerActor(browser, await tableLink('1'))).page;
  const lassi = customer.getByRole('button', { name: /লাচ্ছি/ });
  const borhani = customer.getByRole('button', { name: /বোরহানি/ });
  await expect(borhani).toContainText(taka(6000));
  await addToCart(customer, 'লাচ্ছি'); // already in the cart when it runs out

  // The manager has the menu list open (category পানীয়).
  const manager = (await emailActor(browser, 'manager')).page;
  await manager.goto('/admin/menu');
  await manager.getByRole('navigation', { name: tr('catalog.menu.categoriesLabel') }).getByRole('button', { name: tr('catalog.menu.itemCount', { count: 3 }), exact: false }).filter({ hasText: 'পানীয়' }).click();
  const lassiSwitch = manager.getByRole('switch', { name: /লাচ্ছি/ });
  await expect(lassiSwitch).toHaveAttribute('aria-checked', 'true');

  // --- the kitchen: sold out ------------------------------------------------------------------------------------------
  const kitchen = (await pinActor(browser, 'kitchen')).page;
  await kitchen.getByRole('button', { name: tr('kitchen.stock.open') }).click();
  const dialog = kitchen.getByRole('dialog');
  await dialog.getByLabel(tr('kitchen.stock.search')).fill('লাচ্ছি');
  const sw = dialog.getByRole('switch', { name: /লাচ্ছি/ });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(dialog.getByTestId('sold-out-count')).toHaveText(tr('kitchen.stock.soldOutCount', { count: 1 }));

  // Staff are live: the manager's switch flipped without a reload.
  await expect(lassiSwitch).toHaveAttribute('aria-checked', 'false');

  // --- the manager changes a price ------------------------------------------------------------------------------------
  await manager.getByRole('link', { name: 'বোরহানি', exact: true }).click();
  await manager.getByLabel(literal(tr('catalog.editor.price'))).fill('75');
  await manager.getByRole('button', { name: tr('catalog.editor.save') }).click();
  await expect(manager.getByText(tr('catalog.editor.saved')).first()).toBeVisible();

  // --- the customer: told when sending, then sees the new menu ----------------------------------------------------------
  await customer.getByRole('link', { name: new RegExp(tr('customer.menu.viewCart')) }).click();
  await customer.getByRole('button', { name: tr('customer.cart.send') }).click();
  await expect(customer.getByText(tr('customer.cart.unavailable'))).toBeVisible();
  await expect(customer.getByText(tr('customer.cart.lineSoldOut'))).toBeVisible(); // the exact line the server named
  await expect(customer.getByRole('button', { name: tr('customer.cart.send') })).toBeDisabled();
  await customer.getByRole('button', { name: tr('customer.cart.removeLine') }).click();
  await customer.getByRole('link', { name: tr('customer.cart.backToMenu') }).first().click();
  await customer.reload();
  await expect(lassi).toBeDisabled();
  await expect(lassi).toContainText(tr('customer.menu.soldOut'));
  await expect(borhani).toContainText(taka(7500));

  // --- both are in the audit log ----------------------------------------------------------------------------------------
  await manager.goto('/admin/audit');
  const rows = manager.getByRole('table').getByRole('row');
  const priceRow = rows.filter({ hasText: tr('ops.audit.actions.menu.item.price_change') });
  await expect(priceRow).toHaveCount(1);
  await expect(priceRow).toContainText(`Demo manager (${tr('roles.manager')})`);
  // The kitchen's switch is an item update under the kitchen user's own name (the manager's save logged an update too).
  const soldOutRow = rows.filter({ hasText: tr('ops.audit.actions.menu.item.update') }).filter({ hasText: `Demo kitchen (${tr('roles.kitchen')})` });
  await expect(soldOutRow).toHaveCount(1);
});
