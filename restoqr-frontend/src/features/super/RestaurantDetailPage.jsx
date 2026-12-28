import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Tag } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import BackLink from '../../components/staff/BackLink.jsx';
import { Badge, Banner, Button, Card, Chip, ChipRow, EmptyState, LoadingStatus, Skeleton } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { useOnline } from '../../lib/syncQueue.js';
import FadeIn from '../../components/staff/FadeIn.jsx';
import { KpiSkeleton } from '../../components/staff/Skeletons.jsx';
import { InitialsTile } from '../admin/tiles.jsx';
import AddOutletDialog from './AddOutletDialog.jsx';
import { useRestaurant } from './api.js';
import RestaurantStatus from './RestaurantStatus.jsx';
import SuspendDialog from './SuspendDialog.jsx';
import DeleteRestaurantDialog from './DeleteRestaurantDialog.jsx';
import AuditTab from './view/AuditTab.jsx';
import MenuTab from './view/MenuTab.jsx';
import OverviewTab from './view/OverviewTab.jsx';
import RefundsTab from './view/RefundsTab.jsx';
import ReportsTab from './view/ReportsTab.jsx';
import StaffTab from './view/StaffTab.jsx';
import TablesTab from './view/TablesTab.jsx';

// The tabs of the "look inside" view (D59), in the order the owner meets them. Each is read only.
const TABS = [
  ['overview', OverviewTab],
  ['menu', MenuTab],
  ['tables', TablesTab],
  ['staff', StaffTab],
  ['refunds', RefundsTab],
  ['reports', ReportsTab],
  ['audit', AuditTab],
];
const TAB_VIEW = Object.fromEntries(TABS);

// S3: one restaurant. Its details and suspend/reactivate, and (D59) a read-only look inside it: overview, menu, tables, staff, refunds, reports and the audit log.
export default function RestaurantDetailPage() {
  const { t } = useTranslation();
  const { id, tab = 'overview' } = useParams();
  const online = useOnline();
  const query = useRestaurant(id);
  const [confirming, setConfirming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();

  const back = <BackLink to="/super">{t('super.detail.back')}</BackLink>;

  if (query.isPending) {
    return (
      <section className="mx-auto max-w-5xl">
        {back}
        <LoadingStatus className="space-y-4">
          <div aria-hidden="true" className="flex items-center gap-4 rounded-3xl bg-brand-soft p-5 md:p-7">
            <Skeleton className="size-16 shrink-0 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-4 w-28" />
            </div>
            <Skeleton className="hidden h-12 w-32 sm:block" />
          </div>
          <div aria-hidden="true" className="flex gap-2 overflow-hidden">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-11 w-28 shrink-0 rounded-full" />
            ))}
          </div>
          <KpiSkeleton count={4} className="lg:grid-cols-4" />
        </LoadingStatus>
      </section>
    );
  }

  if (query.isError) {
    // Unknown id and an id from nowhere look the same (never reveal anything): a plain not-found card.
    const notFound = errorCode(query.error) === 'NOT_FOUND';
    return (
      <section className="mx-auto max-w-5xl">
        {back}
        <Card role={notFound ? undefined : 'alert'} className="mt-4 text-center">
          {notFound ? (
            <EmptyState title={t('super.detail.notFoundTitle')} />
          ) : (
            <div className="space-y-3">
              <p className="text-lg font-medium">{t('super.detail.loadFailed')}</p>
              <p className="text-text-2">{errorMessage(t, query.error)}</p>
              <Button onClick={() => query.refetch()}>{t('common.retry')}</Button>
            </div>
          )}
        </Card>
      </section>
    );
  }

  if (!TAB_VIEW[tab]) return <Navigate to={`/super/restaurants/${id}`} replace />;
  const { restaurant: r } = query.data;
  const suspended = r.subscriptionStatus === 'suspended';
  const Tab = TAB_VIEW[tab];
  const siblings = r.outlets ?? []; // the other outlets of this restaurant's group (D71), without itself
  // Only a never-paid, stand-alone restaurant can be deleted (D82); the server checks it again and refuses the rest.
  const deletable = r.plan === 'free' && !r.paidUntil && siblings.length === 0;

  return (
    <section className="mx-auto max-w-5xl">
      {back}
      <div className="mb-4 rounded-3xl bg-brand-soft p-5 md:p-7">
        <div className="flex items-center gap-4 md:gap-5">
          <InitialsTile name={r.name} image={r.logo} size="lg" />
          <div className="min-w-0 flex-1">
            <PageHeader
              className="mb-0"
              title={r.name}
              subtitle={<span dir="ltr">{r.slug}</span>}
              actions={
                <>
                  <Button variant="secondary" size="lg" disabled={!online} onClick={() => setAdding(true)}>
                    {t('super.outlet.title')}
                  </Button>
                  <Button variant={suspended ? 'primary' : 'danger'} size="lg" disabled={!online} onClick={() => setConfirming(true)}>
                    {t(suspended ? 'super.action.unsuspend' : 'super.action.suspend')}
                  </Button>
                  {deletable && (
                    <Button variant="secondary" size="lg" disabled={!online} onClick={() => setDeleting(true)}>
                      {t('super.delete.action')}
                    </Button>
                  )}
                </>
              }
            />
            <p className="mt-3 flex flex-wrap items-center gap-2">
              <RestaurantStatus status={r.subscriptionStatus} />
              <Badge tone="neutral" icon={Tag} className="bg-surface px-3 py-1 text-sm">
                {t(`super.plan.${r.plan}`, { defaultValue: r.plan })}
              </Badge>
            </p>
          </div>
        </div>
      </div>

      {siblings.length > 0 && (
        <section aria-labelledby="group-title" className="mb-4 rounded-2xl border border-border-soft bg-surface p-4 md:p-5">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 id="group-title" className="type-subheading text-text">
              {t('super.outlet.group')}
            </h2>
            <p className="type-meta">{t('super.outlet.groupCount', { count: siblings.length + 1 })}</p>
          </div>
          <p className="type-meta">{t('super.outlet.groupBody')}</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {siblings.map((o) => (
              <li key={o.id}>
                <Link to={`/super/restaurants/${o.id}`} aria-label={t('super.outlet.open', { name: o.name })} className="flex min-h-14 items-center gap-3 rounded-xl border border-border-soft px-3 py-2 transition-ui hover:border-border-strong hover:bg-surface-2">
                  <InitialsTile name={o.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate type-label text-text">{o.name}</span>
                    <span dir="ltr" className="block truncate text-caption text-text-2">
                      {o.slug}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-text-3" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Banner tone="info" className="mb-4">
        {t('super.view.readonly')}
      </Banner>
      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('offline.needsInternet')}
        </Banner>
      )}

      <ChipRow label={t('super.view.tabsLabel')} className="mb-5">
        {TABS.map(([k]) => (
          <Chip key={k} as={Link} to={k === 'overview' ? `/super/restaurants/${id}` : `/super/restaurants/${id}/${k}`} active={tab === k} aria-pressed={undefined} aria-current={tab === k ? 'page' : undefined}>
            {t(`super.view.tabs.${k}`)}
          </Chip>
        ))}
      </ChipRow>

      {/* The panel fades in again on every tab (key), so a switch is seen; the content itself is in the page at once. */}
      <FadeIn key={tab}>
        <Tab id={id} restaurant={r} />
      </FadeIn>

      <SuspendDialog restaurant={confirming ? r : null} onClose={() => setConfirming(false)} />
      {deleting && <DeleteRestaurantDialog restaurant={r} onClose={() => setDeleting(false)} onDeleted={() => navigate('/super', { replace: true })} />}
      {adding && <AddOutletDialog restaurant={r} onClose={() => setAdding(false)} />}
    </section>
  );
}
