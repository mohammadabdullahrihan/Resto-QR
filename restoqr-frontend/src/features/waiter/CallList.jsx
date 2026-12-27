import { Bell, BellOff, Check, Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AnimatedList, ListItem } from '../../components/staff/AnimatedList.jsx';
import SoftCard from '../../components/staff/SoftCard.jsx';
import { Button, EmptyState, Illustration, toast } from '../../components/ui/index.js';
import { elapsedSeconds } from '../../lib/format.js';
import { errorMessage } from '../../lib/errors.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useHandleCall } from './api.js';
import OrderAge from './OrderAge.jsx';
import QueryBoundary from './QueryBoundary.jsx';

// A bill request is blue, a waiter call amber: the small icon and the words (in that colour) say which.
const KINDS = {
  waiter: { Icon: Bell, tone: 'text-warning' },
  bill: { Icon: Receipt, tone: 'text-info' },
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
        <AnimatedList className="space-y-4">
          {calls.map((call, i) => {
            const { Icon, tone } = KINDS[call.type] ?? KINDS.waiter;
            return (
              <ListItem key={call.id} index={i}>
                <SoftCard innerClassName="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p id={`call-${call.id}`} className="type-heading text-text">
                      {t('waiter.order.table', { label: call.tableLabel ?? '—' })}
                    </p>
                    <p className={`flex items-center gap-2 text-base font-medium ${tone}`}>
                      <Icon aria-hidden="true" className="size-4" />
                      {t(`waiter.calls.type.${call.type}`, { defaultValue: call.type })}
                    </p>
                  </div>
                  <OrderAge seconds={elapsedSeconds(call.createdAt, now)} plain />
                  <Button size="lg" className="w-full sm:w-auto" aria-describedby={`call-${call.id}`} disabled={!online} loading={handle.isPending && handle.variables === call.id} onClick={() => act(call)}>
                    <Check aria-hidden="true" className="size-5" />
                    {t('waiter.calls.handled')}
                  </Button>
                </SoftCard>
              </ListItem>
            );
          })}
        </AnimatedList>
      )}
    </QueryBoundary>
  );
}
