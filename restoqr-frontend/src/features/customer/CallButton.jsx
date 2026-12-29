import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BellRing, Receipt } from 'lucide-react';
import { Button, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { useNow } from '../../lib/useNow.js';
import { usePlaceCall } from './orderApi.js';
import { useCooldown } from './callCooldown.js';
import { useOnline } from './util.js';

// The dialog (and the Sheet code behind it) is only needed once someone taps 'call waiter': keep it out of the first load.
const ConfirmDialog = lazy(() => import('../../components/ui/Sheet.jsx').then((m) => ({ default: m.ConfirmDialog })));

const COOLDOWN_SECONDS = 60; // the server enforces 60 s per (table, type); this only mirrors it

const ICON = { waiter: BellRing, bill: Receipt };

/**
 * "ওয়েটার ডাকুন" (asks first) and "বিল চাই" (POST /public/calls). After a call the button shows "ডাকা হয়েছে"
 * with the seconds left; a 429 from the server (someone else at the table already called) starts the same countdown.
 */
export default function CallButton({ type, variant = 'secondary', size = 'md', className }) {
  const { t } = useTranslation();
  const online = useOnline();
  const call = usePlaceCall();
  const { until, from } = useCooldown((s) => s[type]);
  const start = useCooldown((s) => s.start);
  const [asking, setAsking] = useState(false);
  const now = useNow(until ? 1000 : 3_600_000); // ticks each second while a countdown may be running
  const left = Math.max(0, Math.ceil((until - Math.max(now, from)) / 1000));
  const cooling = left > 0;
  const Icon = ICON[type];

  const send = () => {
    setAsking(false);
    call.mutate(type, {
      onSuccess: () => {
        start(type, COOLDOWN_SECONDS);
        toast.success(t(`customer.call.${type}Sent`));
      },
      onError: (err) => {
        if (errorCode(err) === 'RATE_LIMITED') {
          const seconds = Number(err.details?.retryAfterSeconds) || COOLDOWN_SECONDS;
          start(type, seconds);
          toast.info(t('customer.call.already', { seconds }));
        } else if (errorCode(err) !== 'TABLE_TOKEN_INVALID') {
          toast.error(errorMessage(t, err));
        }
      },
    });
  };

  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        loading={call.isPending}
        disabled={cooling || !online}
        onClick={type === 'waiter' ? () => setAsking(true) : send}
      >
        <Icon aria-hidden="true" className="size-5" />
        {cooling ? t(`customer.call.${type}Cooling`, { seconds: left }) : t(`customer.call.${type}`)}
      </Button>
      {type === 'waiter' && asking && (
        <Suspense fallback={null}>
        <ConfirmDialog
          open={asking}
          title={t('customer.call.waiterAskTitle')}
          body={t('customer.call.waiterAskBody')}
          confirmLabel={t('customer.call.waiterAskYes')}
          onConfirm={send}
          onCancel={() => setAsking(false)}
        />
        </Suspense>
      )}
    </>
  );
}
