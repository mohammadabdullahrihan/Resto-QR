import { Bell, Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Card, EmptyState, toast } from '../../components/ui/index.js';
import { elapsedSeconds } from '../../lib/format.js';
import { errorMessage } from '../../lib/errors.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useHandleCall } from './api.js';
import OrderAge from './OrderAge.jsx';
import QueryBoundary from './QueryBoundary.jsx';

const ICON = { waiter: Bell, bill: Receipt };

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
      empty={<EmptyState icon={Bell} title={t('waiter.calls.empty')} />}
    >
      {(calls) => (
        <ul className="space-y-3">
          {calls.map((call) => {
            const Icon = ICON[call.type] ?? Bell;
            return (
              <li key={call.id}>
                <Card className="flex flex-wrap items-center gap-3">
                  <Icon aria-hidden="true" className="size-6 shrink-0 text-warning" />
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-medium">{t('waiter.order.table', { label: call.tableLabel ?? '—' })}</p>
                    <p className="text-text-2">{t(`waiter.calls.type.${call.type}`, { defaultValue: call.type })}</p>
                  </div>
                  <OrderAge seconds={elapsedSeconds(call.createdAt, now)} plain />
                  <Button size="lg" disabled={!online} loading={handle.isPending && handle.variables === call.id} onClick={() => act(call)}>
                    {t('waiter.calls.handled')}
                  </Button>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </QueryBoundary>
  );
}
