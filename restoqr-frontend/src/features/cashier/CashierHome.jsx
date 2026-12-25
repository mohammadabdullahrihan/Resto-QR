import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Receipt, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../components/PageHeader.jsx';
import StaffSoundToggle from '../../components/StaffSoundToggle.jsx';
import { Banner, Button, cx, EmptyState, Illustration, Input, LoadingStatus, Money, Skeleton } from '../../components/ui/index.js';
import { errorMessage, isNetworkError } from '../../lib/errors.js';
import { elapsedSeconds } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useNow } from '../../lib/useNow.js';
import { useSessions } from './api.js';
import BillCallAlert from './BillCallAlert.jsx';

// One status word per row, in the real status colour (billing = green, still eating = grey). Whole class names so Tailwind sees them.
const STATUS_TEXT = { open: 'text-text-2', billing: 'font-bold text-status-ready-fg' };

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
    <section className="mx-auto max-w-3xl">
      <PageHeader title={t('pages.cashier')} subtitle={t('cashier.list.subtitle')} actions={<StaffSoundToggle role="cashier" />} />
      <BillCallAlert />

      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('cashier.offlineBanner')}
        </Banner>
      )}

      {query.isSuccess && all.length > 0 && (
        <dl className="surface-flat mb-6 grid grid-cols-2">
          <div className="col-span-2 p-4">
            <dt className="type-meta">{t('cashier.list.stats.outstanding')}</dt>
            <dd className="type-stat-lg text-text">
              <Money paisa={outstanding} />
            </dd>
          </div>
          <div className="border-t border-border-soft p-4">
            <dt className="type-meta">{t('cashier.list.stats.tables')}</dt>
            <dd className="text-2xl font-medium tabular-nums text-text">{all.length}</dd>
          </div>
          <div className="border-l border-t border-border-soft p-4">
            <dt className="type-meta">{t('cashier.list.stats.billing')}</dt>
            <dd className="text-2xl font-medium tabular-nums text-text">{billingCount}</dd>
          </div>
        </dl>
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
        <ul className="surface-flat divide-y divide-border-soft overflow-hidden">
          {rows.map((s) => {
            const minutes = Math.floor(elapsedSeconds(s.openedAt, now) / 60);
            return (
              <li key={s.id}>
                <Link to={`/staff/cashier/sessions/${s.id}`} className="flex min-h-16 items-center gap-4 px-4 py-2 transition-ui hover:bg-surface-2 focus-visible:-outline-offset-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate type-heading text-text">{s.tableLabel ? t('cashier.list.table', { label: s.tableLabel }) : t('cashier.list.unknownTable')}</span>
                    <span className="block text-sm text-text-2">
                      {ageLabel(t, minutes)}
                      {s.orderCount > 0 && <> · {t('cashier.list.orders', { count: s.orderCount })}</>}
                    </span>
                  </span>
                  <span className={cx('w-16 shrink-0 text-base', STATUS_TEXT[s.status] ?? STATUS_TEXT.open)}>{t(`cashier.session.${s.status}`)}</span>
                  <Money paisa={s.runningTotal} className="w-24 shrink-0 text-right text-lg font-bold text-text" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Row-shaped placeholders (name + age, status, amount) so the list does not jump when it loads. */
function ListSkeleton() {
  return (
    <LoadingStatus className="surface-flat divide-y divide-border-soft overflow-hidden">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} aria-hidden="true" className="flex min-h-16 items-center gap-4 px-4 py-2">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-4 w-36" />
          </div>
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-6 w-24" />
        </div>
      ))}
    </LoadingStatus>
  );
}
