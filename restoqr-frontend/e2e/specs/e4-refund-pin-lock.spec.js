// P4-17 / E4: refunds need a manager's or owner's PIN. The cashier asks; three wrong PINs lock THAT cashier + approver pair
// (5 minutes, per requester and approver since 2026-12-20: docs/05 ApprovalAttempt); once the lock is over (the control
// channel moves it into the past) the right PIN approves, and the owner/manager audit log shows what happened.
import { expect, test } from '@playwright/test';
import { DEMO, emailActor } from '../lib/actors.js';
import { servedOrder } from '../lib/api.js';
import { tr, taka } from '../lib/i18n.js';
import { expireApprovalLocks, resetData } from '../lib/stack.js';

test.beforeEach(resetData);

test('E4: refund request, three wrong PINs lock the pair, the right PIN after the lock approves, audit shows it', async ({ browser }) => {
  const order = await servedOrder('5', [['কাচ্চি বিরিয়ানি', 1]]); // ৳350 + 5% + 5% = ৳385
  const cashier = (await emailActor(browser, 'cashier')).page;

  // Pay the bill in cash first: a refund needs a payment.
  await cashier.getByRole('link', { name: new RegExp(tr('cashier.list.table', { label: '5' })) }).click();
  await cashier.getByRole('button', { name: tr('cashier.pay.exact') }).click();
  await cashier.getByRole('button', { name: tr('cashier.pay.submit') }).click();
  await expect(cashier.getByText(tr('cashier.pay.success')).first()).toBeVisible();

  // The cashier asks for a refund. Nothing moves yet: it waits for a manager.
  await cashier.getByRole('button', { name: tr('cashier.refund.askFor', { orderNo: order.orderNo }) }).click();
  const ask = cashier.getByRole('dialog');
  await expect(ask.getByLabel(tr('cashier.refund.amount'))).toHaveValue('385.00'); // pre-filled with everything the order paid
  await ask.getByLabel(tr('cashier.refund.amount')).fill('100');
  await ask.getByLabel(tr('cashier.refund.reason')).selectOption({ label: tr('cashier.refund.reasons.quality_issue') });
  await ask.getByRole('button', { name: tr('cashier.refund.submit') }).click();
  await expect(cashier.getByText(tr('cashier.refund.requestedToast')).first()).toBeVisible();
  const refunds = cashier.getByRole('list', { name: tr('cashier.refund.list') });
  await expect(refunds).toContainText(tr('cashier.refund.status.requested'));
  await expect(refunds).toContainText(taka(10000));

  // Approving: pick the manager and key in a PIN.
  await refunds.getByRole('button', { name: tr('cashier.refund.approve') }).click();
  const pin = cashier.getByRole('dialog');
  await pin.getByLabel(tr('approver.who')).selectOption({ label: `Demo manager · ${tr('roles.manager')}` });
  const typePin = async (digits) => {
    for (const d of digits) await pin.getByRole('button', { name: d, exact: true }).click();
  };
  const confirm = pin.getByRole('button', { name: tr('cashier.refund.approve') });

  for (let strike = 1; strike <= 3; strike += 1) {
    await typePin('9999');
    await confirm.click();
    await expect(pin.getByText(tr('errors.INVALID_CREDENTIALS'))).toBeVisible();
    await expect(pin.getByRole('img', { name: tr('approver.entered', { count: 0 }) })).toBeVisible(); // the wrong PIN is cleared after every strike
  }

  // The pair is locked now: even the RIGHT PIN is refused.
  await typePin(DEMO.approvalPins.manager);
  await confirm.click();
  await expect(pin.getByText(tr('errors.PIN_LOCKED'))).toBeVisible();
  await expect(refunds).toContainText(tr('cashier.refund.status.requested'));

  // Five minutes later (the control channel moves the lock into the past): the right PIN approves.
  await expireApprovalLocks();
  await typePin(DEMO.approvalPins.manager);
  await confirm.click();
  await expect(cashier.getByText(tr('cashier.refund.approvedToast')).first()).toBeVisible();
  await expect(refunds).toContainText(tr('cashier.refund.status.approved'));
  await expect(cashier.getByText(tr('cashier.refund.refundedSoFar', { amount: taka(10000) }))).toBeVisible();

  // The manager's audit log shows the lock and the approval, newest first.
  const manager = (await emailActor(browser, 'manager')).page;
  await manager.goto('/admin/audit');
  const rows = manager.getByRole('table').getByRole('row');
  const approved = rows.filter({ hasText: tr('ops.audit.actions.refund.approve') });
  await expect(approved).toHaveCount(1);
  await expect(approved).toContainText(`Demo manager (${tr('roles.manager')})`); // recorded under the APPROVER, not the cashier
  await expect(approved).toContainText(taka(10000));
  await expect(rows.filter({ hasText: tr('ops.audit.actions.refund.request') })).toHaveCount(1);
  const locked = rows.filter({ hasText: tr('ops.audit.actions.auth.pin_locked') });
  await expect(locked).toHaveCount(1);
  await expect(locked).toContainText(`Demo cashier (${tr('roles.cashier')})`); // the requester who guessed
});
