import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ConciergeBell, Flame, Inbox as InboxIcon, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AnimatedList, ListItem } from '../../components/staff/AnimatedList.jsx';
import usePageTitle from '../../components/staff/usePageTitle.js';
import { Banner, buttonClass, EmptyState, Illustration, TabPanel, Tabs } from '../../components/ui/index.js';
import { EVENTS } from '../../lib/events.js';
import { useNewItems, usePolling } from '../../lib/livePoll.js';
import { useSocketEvent } from '../../lib/staffSocket.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useNow } from '../../lib/useNow.js';
import { ACTIVE_STATUSES, useCalls, useOrders, useTableLabels } from './api.js';
import CallList from './CallList.jsx';
import OrderCard from './OrderCard.jsx';
import QueryBoundary from './QueryBoundary.jsx';
import { useServeAction } from './useServe.js';

// An icon in front of each tab label (decorative: the words name the tab).
const tabLabel = (Icon, text) => (
  <>
    <Icon aria-hidden="true" className="size-5 shrink-0" />
    {text}
  </>
);

/** W1: orders waiting for a waiter's confirmation, the orders in progress, and the open calls (docs/02 §4.3). */
export default function Inbox() {
  const { t } = useTranslation();
  usePageTitle(t('waiter.inbox.title'));
  const [tab, setTab] = useState('new');
  const now = useNow(1000);
  const online = useOnline();
  const labels = useTableLabels();
  const placed = useOrders(['placed']);
  const polling = usePolling();
  const ongoing = useOrders(ACTIVE_STATUSES, { enabled: tab === 'ongoing' });
  const calls = useCalls('open');
  const { serve, servingId } = useServeAction();

  // Orders that arrive while this screen is open get the highlight; the sound and toast are in WaiterLayout.
  const [fresh, setFresh] = useState(() => new Set());
  const onNew = useCallback((p) => p?.id && setFresh((prev) => new Set(prev).add(p.id)), []);
  useSocketEvent(EVENTS.ORDER_NEW, onNew);
  useNewItems(placed.data, { active: polling, onNew: (o) => onNew(o) });

  const tabs = [
    { id: 'new', label: tabLabel(InboxIcon, t('waiter.inbox.tabs.new')), badge: placed.data?.length || undefined },
    { id: 'ongoing', label: tabLabel(Flame, t('waiter.inbox.tabs.ongoing')) },
    { id: 'calls', label: tabLabel(Bell, t('waiter.inbox.tabs.calls')), badge: calls.data?.length || undefined },
  ];

  return (
    <section className="pb-24">
      <h1 className="sr-only">{t('waiter.inbox.title')}</h1>
      {!online && (
        <Banner tone="warning" className="mb-3">
          {t('waiter.inbox.offline')}
        </Banner>
      )}
      <Tabs tabs={tabs} value={tab} onChange={setTab} label={t('waiter.inbox.title')} size="lg" className="mb-4" />

      {tab === 'new' && (
        <TabPanel id="new">
          <QueryBoundary
            query={placed}
            isEmpty={(rows) => rows.length === 0}
            empty={<EmptyState icon={InboxIcon} illustration={<Illustration name="receipt" />} title={t('waiter.inbox.emptyNew')} />}
          >
            {(rows) => (
              <AnimatedList className="space-y-4">
                {rows.map((o, i) => (
                  <ListItem key={o.id} index={i}>
                    <OrderCard order={o} tableLabel={labels.get(o.tableId)} now={now} fresh={fresh.has(o.id)} />
                  </ListItem>
                ))}
              </AnimatedList>
            )}
          </QueryBoundary>
        </TabPanel>
      )}

      {tab === 'ongoing' && (
        <TabPanel id="ongoing">
          <QueryBoundary
            query={ongoing}
            isEmpty={(rows) => rows.length === 0}
            empty={<EmptyState icon={ConciergeBell} illustration={<Illustration name="plate" />} title={t('waiter.inbox.emptyOngoing')} />}
            actions={false}
          >
            {(rows) => (
              <AnimatedList className="space-y-4">
                {rows.map((o, i) => (
                  <ListItem key={o.id} index={i}>
                    <OrderCard order={o} tableLabel={labels.get(o.tableId)} now={now} showStatus onServe={serve} serving={servingId === o.id} />
                  </ListItem>
                ))}
              </AnimatedList>
            )}
          </QueryBoundary>
        </TabPanel>
      )}

      {tab === 'calls' && (
        <TabPanel id="calls">
          <CallList query={calls} now={now} />
        </TabPanel>
      )}

      <Link to="/staff/waiter/new" className={buttonClass({ size: 'lg', className: 'fixed bottom-4 right-4 z-sticky rounded-full px-6 elevate-lg' })}>
        <Plus aria-hidden="true" className="size-5" />
        {t('waiter.inbox.newOrder')}
      </Link>
    </section>
  );
}
