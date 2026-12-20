import { Bell, BellOff, Check, Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, cx, EmptyState, IconTile, Illustration, toast } from '../../components/ui/index.js';
import { elapsedSeconds } from '../../lib/format.js';
import { errorMessage } from '../../lib/errors.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useHandleCall } from './api.js';
import OrderAge from './OrderAge.jsx';
import QueryBoundary from './QueryBoundary.jsx';

// A bill request is blue, a waiter call amber: the strip, the icon tile and the words all say which.
const KINDS = {
  waiter: { Icon: Bell, tone: 'warning', strip: 'bg-warning' },
  bill: { Icon: Receipt, tone: 'info', strip: 'bg-info' },
};

/** Open waiter/bill calls, longest-waiting first, each with "handled" (docs/02 §4.3 W1). Needs the server. */
export default function CallList({ query, now }) {
  const { t } = useTranslation();
  const online = useOnline();
  const handle = useHandleCall();
  const act = (call) => handle.mutate(call.id, { onError: (e) => toast.error(errorMessage(t, e)) });

  return (
    <QueryBoundary
      query={query}
      isEmpty={(calls) => calls.length === 0}
      empty={<EmptyState icon={BellOff} illustration={<Illustration name="bell" />} title={t('waiter.calls.empty')} />}
      actions={false}
    >
      {(calls) => (
        <ul className="space-y-3">
          {calls.map((call) => {
            const { Icon, tone, strip } = KINDS[call.type] ?? KINDS.waiter;
            return (
              <li key={call.id}>
                <div className="surface-raised flex overflow-hidden">
                  <span aria-hidden="true" className={cx('w-2 shrink-0', strip)} />
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3 p-4">
                    <IconTile icon={Icon} tone={tone} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="type-title text-text">{t('waiter.order.table', { label: call.tableLabel ?? '—' })}</p>
                      <p className="type-subheading text-text-2">{t(`waiter.calls.type.${call.type}`, { defaultValue: call.type })}</p>
                    </div>
                    <OrderAge seconds={elapsedSeconds(call.createdAt, now)} plain />
                    <Button size="lg" className="w-full sm:w-auto" disabled={!online} loading={handle.isPending && handle.variables === call.id} onClick={() => act(call)}>
                      <Check aria-hidden="true" className="size-5" />
                      {t('waiter.calls.handled')}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </QueryBoundary>
  );
}
