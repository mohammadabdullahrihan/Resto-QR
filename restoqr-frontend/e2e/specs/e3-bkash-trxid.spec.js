// P4-16 / E3: a bKash TrxID can pay one bill only. The same TrxID on a second table is refused with a message and takes
// no money; a different, valid TrxID is accepted.
import { expect, test } from '@playwright/test';
import { emailActor } from '../lib/actors.js';
import { servedOrder } from '../lib/api.js';
import { tr } from '../lib/i18n.js';
import { resetData } from '../lib/stack.js';

test.beforeEach(resetData);

test('E3: duplicate bKash TrxID is blocked, a correct one is accepted', async ({ browser }) => {
  await servedOrder('3', [['সাদা ভাত', 2], ['বোরহানি', 1]]);
  await servedOrder('4', [['ডিম ভাজি', 1]]);

  const { page } = await emailActor(browser, 'cashier');
  const table = (label) => page.getByRole('link', { name: new RegExp(tr('cashier.list.table', { label })) });
  const trx = page.getByLabel(tr('cashier.pay.trx'));
  const submit = page.getByRole('button', { name: tr('cashier.pay.submit') });
  const bkash = () => page.getByText(tr('cashier.methods.bkash'), { exact: true }).click();

  // Table 3 pays with bKash. A TrxID that is too short cannot be submitted.
  await table('3').click();
  await bkash();
  await trx.fill('ABC');
  await expect(page.getByText(tr('cashier.pay.trxInvalid'))).toBeVisible();
  await expect(submit).toBeDisabled();
  await trx.fill('bk7a91q2zt'); // typed in lower case: the field upper-cases it
  await expect(trx).toHaveValue('BK7A91Q2ZT');
  await submit.click();
  await expect(page.getByText(tr('cashier.pay.success')).first()).toBeVisible();
  await page.getByRole('link', { name: tr('cashier.pay.done') }).click();
  await expect(table('3')).toHaveCount(0); // paid and closed

  // Table 4 tries the same TrxID: refused, nothing is taken.
  await table('4').click();
  await bkash();
  await trx.fill('BK7A91Q2ZT');
  await submit.click();
  await expect(page.getByText(tr('cashier.pay.trxUsed'))).toBeVisible();
  await expect(page.getByText(tr('cashier.pay.success'))).toHaveCount(0);
  await expect(trx).toBeVisible(); // still on the payment form

  // A different TrxID goes through, and that table closes.
  await trx.fill('BK3C58M0PW');
  await expect(page.getByText(tr('cashier.pay.trxUsed'))).toHaveCount(0); // editing clears the old message
  await submit.click();
  await expect(page.getByText(tr('cashier.pay.success')).first()).toBeVisible();
  await page.getByRole('link', { name: tr('cashier.pay.done') }).click();
  await expect(page.getByText(tr('cashier.list.empty'))).toBeVisible();
});
