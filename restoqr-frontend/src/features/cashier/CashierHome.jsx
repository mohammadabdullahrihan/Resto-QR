import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Receipt, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../components/PageHeader.jsx';
import StaffSoundToggle from '../../components/StaffSoundToggle.jsx';
import { Banner, Button, Card, EmptyState, Input, Money, SkeletonList, cx } from '../../components/ui/index.js';
import { errorMessage, isNetworkError } from '../../lib/errors.js';
import { elapsedSeconds } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useNow } from '../../lib/useNow.js';
import { useSessions } from './api.js';
import BillCallAlert from './BillCallAlert.jsx';

const CHIP = {
  open: 'bg-status-confirmed-bg text-status-confirmed-fg',
  billing: 'bg-status-ready-bg text-status-ready-fg',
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

  return (
    <section className="mx-auto max-w-4xl">
      <PageHeader title={t('pages.cashier')} subtitle={t('cashier.list.subtitle')} actions={<StaffSoundToggle role="cashier" />} />
      <BillCallAlert />

      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('cashier.offlineBanner')}
        </Banner>
      )}

      <div className="mb-4 max-w-sm">
        <Input label={t('cashier.list.search')} type="search" value={search} onChange={(e) => setSearch(e.target.value)} size="lg" autoComplete="off" />
      </div>

      {query.isError && (
        <Banner tone={isNetworkError(query.error) ? 'warning' : 'danger'} className="mb-4" action={<Button variant="secondary" onClick={() => query.refetch()}>{t('common.retry')}</Button>}>
          {errorMessage(t, query.error)}
        </Banner>
      )}

      {query.isPending && <SkeletonList rows={4} rowClassName="h-20" />}

      {nothingOpen && <EmptyState icon={Receipt} title={t('cashier.list.empty')} body={t('cashier.list.emptyBody')} />}
      {noMatch && <EmptyState icon={Search} title={t('common.noResults')} />}

      {rows.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((s) => (
            <li key={s.id}>
              <Card as={Link} to={`/staff/cashier/sessions/${s.id}`} interactive className="min-h-12">
                <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xl font-bold">{s.tableLabel ? t('cashier.list.table', { label: s.tableLabel }) : t('cashier.list.unknownTable')}</p>
                  <p className="text-text-2">
                    {t('cashier.list.orders', { count: s.orderCount })} · {ageLabel(t, Math.floor(elapsedSeconds(s.openedAt, now) / 60))}
                  </p>
                </div>
                <div className="text-right">
                  <Money paisa={s.runningTotal} className="block text-xl font-bold" />
                  <span className={cx('mt-1 inline-block rounded-full px-3 py-1 text-sm font-medium', CHIP[s.status] ?? CHIP.open)}>{t(`cashier.session.${s.status}`)}</span>
                </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
