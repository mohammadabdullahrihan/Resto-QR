import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '../../components/ui/index.js';
import { EVENTS } from '../../lib/events.js';
import { useSocketEvent } from '../../lib/staffSocket.js';
import { useSoundUnlock, useStaffSound, vibrate } from '../../lib/staffSound.js';

// A bill request must not vanish while the cashier is busy with a payment: the toast stays until dismissed
// (same trick as the waiter's new-order toast; the largest delay setTimeout accepts).
const UNTIL_DISMISSED = 2 ** 31 - 1;

/**
 * Renders nothing. When a table asks for the bill (`call:new` with type 'bill', which the server already sends to the
 * cashier too: staff rooms map cashier → waiters) it plays the cashier tone if the cashier turned sound on, vibrates,
 * and shows a toast naming the table. Waiter calls are not the cashier's business and stay silent.
 * Mounted on every cashier screen, so the alert works while a bill is open.
 */
export default function BillCallAlert() {
  const { t } = useTranslation();
  useSoundUnlock('cashier');
  const onCall = useCallback(
    (p) => {
      if (p?.type !== 'bill') return;
      useStaffSound.getState().notify('cashier');
      vibrate();
      toast.info(t('cashier.alerts.billCall', { table: p.tableLabel ?? '—' }), { duration: UNTIL_DISMISSED });
    },
    [t],
  );
  useSocketEvent(EVENTS.CALL_NEW, onCall);
  return null;
}
