import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays, ChevronRight } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import { Banner, Button, buttonClass, Card, Chip, ChipRow, EmptyState, Illustration } from '../../components/ui/index.js';
import ResponsiveList from '../admin/ResponsiveList.jsx';
import { InitialsTile } from '../admin/tiles.jsx';
import SuperNav from './SuperNav.jsx';
import { errorMessage } from '../../lib/errors.js';
import { formatDay } from '../../lib/format.js';
import { useIdleRestaurants } from './api.js';

const WINDOWS = [30, 60, 90, 180];

/** "last used" in words: the newest order or sign-in, whichever is later, or "never used" when there is none after the day it was created. */
const lastUse = (r) => {
  const used = [r.lastOrderAt, r.lastLoginAt].filter(Boolean).sort().at(-1);
  return used ? formatDay(used) : null;
};

// S7 (D86): free restaurants nobody has used for a while, longest idle first. The platform owner reads the list and deletes by hand from the
// restaurant's own page (D82). Nothing here deletes, and the list only ever holds never-paid, stand-alone restaurants.
export default function IdlePage() {
  const { t } = useTranslation();
  const [days, setDays] = useState(60);
  const query = useIdleRestaurants(days);
  const rows = query.data?.items ?? [];

  const columns = [
    {
      key: 'name',
      header: t('super.col.name'),
      render: (r) => (
        <div className="flex items-center gap-3 py-2">
          <InitialsTile name={r.name} size="sm" />
          <Link to={`/super/restaurants/${r.id}`} className="inline-flex min-h-11 items-center rounded-sm text-text underline-offset-4 hover:text-primary hover:underline">
            {r.name}
          </Link>
        </div>
      ),
    },
    { key: 'slug', header: t('super.col.slug'), render: (r) => <span dir="ltr">{r.slug}</span> },
    { key: 'idle', header: t('super.idle.col.idle'), render: (r) => <span className="font-medium tabular-nums">{t('super.idle.days', { count: r.idleDays })}</span> },
    { key: 'last', header: t('super.idle.col.last'), render: (r) => lastUse(r) ?? t('super.idle.neverUsed') },
    { key: 'orders', header: t('super.idle.col.orders'), render: (r) => <span className="tabular-nums">{r.orders}</span> },
    { key: 'createdAt', header: t('super.col.created'), render: (r) => formatDay(r.createdAt) },
  ];
  const rowActions = (r, btn) => (
    <Link to={`/super/restaurants/${r.id}`} className={buttonClass({ variant: 'primary', size: btn.size })} aria-label={`${t('super.idle.review')}: ${r.name}`}>
      {t('super.idle.review')}
    </Link>
  );
  const card = (r) => (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <InitialsTile name={r.name} size="lg" />
        <div className="min-w-0 flex-1">
          <Link to={`/super/restaurants/${r.id}`} className="inline-flex min-h-11 items-center gap-1 break-words rounded-sm type-subheading text-text underline-offset-4 hover:text-primary hover:underline">
            {r.name}
            <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-primary" />
          </Link>
          <p dir="ltr" className="text-sm text-text-2">
            {r.slug}
          </p>
        </div>
        <p className="shrink-0 rounded-full bg-warning-bg px-3 py-1 text-sm font-bold tabular-nums text-warning">{t('super.idle.days', { count: r.idleDays })}</p>
      </div>
      <div className="space-y-1 rounded-xl bg-surface-2 p-3 text-sm text-text-2">
        <p className="flex items-center gap-2">
          <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
          <span>{lastUse(r) ? t('super.idle.lastUsed', { date: lastUse(r) }) : t('super.idle.neverUsed')}</span>
        </p>
        <p>{t('super.idle.ordersEver', { count: r.orders })}</p>
        <p>{t('super.card.created', { date: formatDay(r.createdAt) })}</p>
      </div>
    </div>
  );

  return (
    <section className="mx-auto max-w-5xl">
      <SuperNav />
      <PageHeader title={t('super.idle.title')} subtitle={t('super.idle.subtitle')} />
      <ChipRow label={t('super.idle.window')} className="mb-4">
        {WINDOWS.map((n) => (
          <Chip key={n} active={days === n} onClick={() => setDays(n)}>
            {t('super.idle.days', { count: n })}
          </Chip>
        ))}
      </ChipRow>
      <Banner tone="info" className="mb-4">
        {t('super.idle.rule')}
      </Banner>
      {query.isError ? (
        <Card role="alert" className="space-y-3 text-center">
          <p className="text-lg font-medium">{t('super.list.errorTitle')}</p>
          <p className="text-text-2">{errorMessage(t, query.error)}</p>
          <Button onClick={() => query.refetch()}>{t('common.retry')}</Button>
        </Card>
      ) : (
        <ResponsiveList
          caption={t('super.idle.title')}
          columns={columns}
          actionsHeader={t('super.col.actions')}
          actions={rowActions}
          card={card}
          cardsOnly
          rows={rows}
          loading={query.isPending}
          empty={<EmptyState illustration={<Illustration name="table" />} boxed title={t('super.idle.emptyTitle', { count: days })} body={t('super.idle.emptyBody')} />}
        />
      )}
    </section>
  );
}
