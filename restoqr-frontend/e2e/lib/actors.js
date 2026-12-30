// One real browser context per person, so sessions, cookies, IndexedDB and service workers never mix. Logins go
// through the real login screen.
import { expect } from '@playwright/test';
import { tr } from './i18n.js';

export const DEMO = {
  slug: 'demo',
  password: 'demo-password-123',
  pins: { waiter: '1111', kitchen: '2222' }, // sign-in PINs
  approvalPins: { manager: '3333', owner: '4444' }, // refund approvals only, never for sign-in
};

const HOME = { owner: /\/admin$/, manager: /\/admin$/, cashier: /\/staff\/cashier$/, waiter: /\/staff\/waiter$/, kitchen: /\/staff\/kitchen$/ };

async function open(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  return { context, page };
}

/** owner | manager | cashier, by e-mail and password. */
export async function emailActor(browser, role) {
  const actor = await open(browser);
  const { page } = actor;
  await page.goto('/login');
  await page.getByLabel(tr('auth.email'), { exact: true }).fill(`${role}@demo.test`);
  await page.getByLabel(tr('auth.password'), { exact: true }).fill(DEMO.password);
  await page.getByRole('button', { name: tr('auth.submit') }).click();
  await expect(page).toHaveURL(HOME[role]);
  return actor;
}

/** waiter | kitchen, by restaurant code and PIN. */
export async function pinActor(browser, role) {
  const actor = await open(browser);
  const { page } = actor;
  await page.goto('/login');
  await page.getByRole('tab', { name: tr('auth.tabPin') }).click();
  await page.getByLabel(tr('auth.restaurantCode'), { exact: true }).fill(DEMO.slug);
  await page.getByLabel(tr('auth.pin'), { exact: true }).fill(DEMO.pins[role]);
  await page.getByRole('button', { name: tr('auth.submit') }).click();
  await expect(page).toHaveURL(HOME[role]);
  return actor;
}

/** A customer who scanned the QR sticker of a table: opens the menu, no login. */
export async function customerActor(browser, linkPath) {
  const actor = await open(browser);
  await actor.page.goto(linkPath);
  return actor;
}

/** Add a dish from the customer menu to the cart (name = Bangla name of the dish). */
export async function addToCart(page, nameBn, { qty = 1 } = {}) {
  await page.getByRole('button', { name: new RegExp(nameBn) }).first().click();
  for (let i = 1; i < qty; i += 1) await page.getByRole('button', { name: tr('common.increase') }).click();
  await page.getByRole('button', { name: new RegExp(`^${tr('customer.item.add')}`) }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); // the sheet closes once the dish is in the cart
}

/** Open the cart and send the order; resolves on the tracking page. Returns the order number shown there. */
export async function sendOrder(page) {
  await page.getByRole('link', { name: new RegExp(tr('customer.menu.viewCart')) }).click();
  await page.getByRole('button', { name: tr('customer.cart.send') }).click();
  await expect(page).toHaveURL(/\/order\//);
  // The order page is a lazy chunk: until it arrives the shell shows the restaurant name as the h1, so wait for the "#<no>" one.
  const heading = await page.getByRole('heading', { level: 1, name: /#\d+/ }).textContent();
  return Number(heading.replace(/\D/g, ''));
}

/** Wait until the service worker controls the page (it only does from the second load of a fresh browser). */
export async function withServiceWorker(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

/** The waiter takes a manual order: table label, [[dish, qty], ...] through the real screen (works offline too). */
export async function takeManualOrder(page, tableLabel, lines) {
  await page.getByRole('link', { name: tr('waiter.nav.newOrder') }).first().click();
  await page.getByRole('button', { name: tableLabel, exact: true }).click();
  for (const [name, qty] of lines) {
    for (let i = 0; i < qty; i += 1) await page.getByRole('button', { name: new RegExp(name) }).first().click();
  }
  await page.getByRole('button', { name: tr('waiter.manual.send') }).click();
}
