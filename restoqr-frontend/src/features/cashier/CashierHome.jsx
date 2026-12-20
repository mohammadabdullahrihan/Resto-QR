import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Armchair, Banknote, ChevronRight, Clock, Receipt, Search, ShoppingBag, Utensils, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../components/PageHeader.jsx';
import StaffSoundToggle from '../../components/StaffSoundToggle.jsx';
import { Banner, Button, Card, cx, EmptyState, IconTile, Illustration, Input, LoadingStatus, Money, PriceTag, Skeleton, StatCard } from '../../components/ui/index.js';
import { errorMessage, isNetworkError } from '../../lib/errors.js';
import { elapsedSeconds } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useNow } from '../../lib/useNow.js';
import { useSessions } from './api.js';
import BillCallAlert from './BillCallAlert.jsx';

// A table asking for its bill (`billing`) is green with a receipt icon, one still eating (`open`) is blue: the strip, the icon and the
// word all say it. Whole class names so Tailwind sees them.
const STATUS = {
  open: { Icon: Utensils, chip: 'bg-status-confirmed-bg text-status-confirmed-fg', strip: 'bg-status-confirmed-fg', tone: 'info' },
  billing: { Icon: Receipt, chip: 'bg-status-ready-bg text-status-ready-fg', strip: 'bg-status-ready-fg', tone: 'success' },
};

/** X1: the tables that still owe money. Tap one to open its bill. */
/** "45 মিনিট ধরে", and from an hour on "২ ঘণ্টা ১০ মিনিট ধরে" (a table open since yesterday must not read "১১০১ মিনিট"). */
const ageLabel = (t, minutes) => (minutes >= 60 ? t('cashier.list.ageHours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t('cashier.list.age', { minutes }));

export default function CashierHome() {
  const { t } = useTranslation();
  const online = useOnline();
  const now = useNow(30_000);
  const [search, setSearch] = useState('');
  const query = useSessions();

  const needle = search.trim().toLowerCase();
  const all = query.data ?? [];
  const rows = all.filter((s) => !needle || (s.tableLabel ?? '').toLowerCase().includes(needle));
  const nothingOpen = query.isSuccess && all.length === 0;
  const noMatch = query.isSuccess && all.length !== 0 && rows.length === 0;
  const outstanding = all.reduce((n, s) => n + (s.runningTotal ?? 0), 0);
  const billingCount = all.filter((s) => s.status === 'billing').length;

  return (
    <section className="mx-auto max-w-4xl">
      <PageHeader icon={Banknote} title={t('pages.cashier')} subtitle={t('cashier.list.subtitle')} actions={<StaffSoundToggle role="cashier" />} />
      <BillCallAlert />

      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('cashier.offlineBanner')}
        </Banner>
      )}

      {query.isSuccess && all.length > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3">
          <StatCard className="col-span-2 md:col-span-1" icon={Wallet} tone="brand" label={t('cashier.list.stats.outstanding')} value={<Money paisa={outstanding} />} />
          <StatCard icon={Armchair} tone="info" label={t('cashier.list.stats.tables')} value={all.length} />
          <StatCard icon={Receipt} tone="success" label={t('cashier.list.stats.billing')} value={billingCount} />
        </div>
      )}

      <div className="mb-4 max-w-sm">
        <Input label={t('cashier.list.search')} type="search" value={search} onChange={(e) => setSearch(e.target.value)} size="lg" autoComplete="off" />
      </div>

      {query.isError && (
        <Banner tone={isNetworkError(query.error) ? 'warning' : 'danger'} className="mb-4" action={<Button variant="secondary" onClick={() => query.refetch()}>{t('common.retry')}</Button>}>
          {errorMessage(t, query.error)}
        </Banner>
      )}

      {query.isPending && <ListSkeleton />}

      {nothingOpen && <EmptyState icon={Receipt} illustration={<Illustration name="receipt" />} title={t('cashier.list.empty')} body={t('cashier.list.emptyBody')} />}
      {noMatch && <EmptyState icon={Search} illustration={<Illustration name="search" />} title={t('common.noResults')} />}

      {rows.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((s) => {
            const { Icon, chip, strip, tone } = STATUS[s.status] ?? STATUS.open;
            return (
              <li key={s.id}>
                <Card as={Link} to={`/staff/cashier/sessions/${s.id}`} interactive padding="none" className="flex min-h-12 overflow-hidden">
                  <span aria-hidden="true" className={cx('w-2 shrink-0', strip)} />
                  <div className="flex min-w-0 flex-1 items-center gap-3 p-4">
                    <IconTile icon={Armchair} tone={tone} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="type-title text-text">{s.tableLabel ? t('cashier.list.table', { label: s.tableLabel }) : t('cashier.list.unknownTable')}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-2">
                        <span className="inline-flex items-center gap-1">
                          <ShoppingBag aria-hidden="true" className="size-4" />
                          {t('cashier.list.orders', { count: s.orderCount })}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock aria-hidden="true" className="size-4" />
                          {ageLabel(t, Math.floor(elapsedSeconds(s.openedAt, now) / 60))}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <PriceTag paisa={s.runningTotal} size="lg" />
                      <span className={cx('inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ring-current/15', chip)}>
                        <Icon aria-hidden="true" className="size-4" />
                        {t(`cashier.session.${s.status}`)}
                      </span>
                    </div>
                    <ChevronRight aria-hidden="true" className="hidden size-5 shrink-0 text-text-3 sm:block" />
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Row-shaped placeholders (strip, tile, two lines, price + chip) so the list does not jump when it loads. */
function ListSkeleton() {
  return (
    <LoadingStatus className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} aria-hidden="true" className="surface-card flex overflow-hidden">
          <div className="w-2 shrink-0 bg-skeleton" />
          <div className="flex flex-1 items-center gap-3 p-4">
            <Skeleton className="size-12 shrink-0 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-7 w-24" />
              <Skeleton className="h-4 w-36" />
            </div>
            <div className="space-y-2">
              <Skeleton className="ml-auto h-6 w-16" />
              <Skeleton className="h-7 w-20 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </LoadingStatus>
  );
}
