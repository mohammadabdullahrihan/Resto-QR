import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../../components/PageHeader.jsx';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Banner, Button, toast } from '../../../components/ui/index.js';
import { Stagger, StaggerItem } from '../../../components/motion/index.js';
import { dhakaDate } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/errors.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useNow } from '../../../lib/useNow.js';
import { useOutletOverview, useOutletReport, useOutlets, useSwitchOutlet } from './api.js';
import CopyMenuDialog from './CopyMenuDialog.jsx';
import { outletErrorMessage, periodRange } from './outletHelpers.js';
import { AddOutletCard, CombinedSales, GroupExplainer, OutletCards, OutletsSkeleton } from './OutletsParts.jsx';

// A11 (D71): the home of an owner's group of outlets. Two or more outlets: the combined sales over a period (ranked, with bars), today's
// numbers and the two actions per outlet (switch, copy the menu here). One outlet: what a group would give. Always last: adding an outlet,
// which is done by hand by the RestoQR team (a card with the price and a link to the contact page), never a form.
export default function OutletsPage() {
  const { t } = useTranslation();
  const online = useOnline();
  const now = useNow(60_000);
  const [period, setPeriod] = useState('today');
  const [copyFrom, setCopyFrom] = useState(null);
  const switching = useSwitchOutlet();

  const list = useOutlets();
  const outlets = list.data?.outlets ?? [];
  const grouped = outlets.length >= 2;
  const current = outlets.find((o) => o.isCurrent) ?? outlets[0];
  const report = useOutletReport(periodRange(period, dhakaDate(now)), grouped);
  const overview = useOutletOverview(grouped);

  const goTo = (outlet) => switching.mutate(outlet.id, { onError: (err) => toast.error(outletErrorMessage(t, err)) });

  return (
    <section className="max-w-5xl">
      <PageHeader title={t('ops.outlets.title')} subtitle={list.data ? t(grouped ? 'ops.outlets.subtitle' : 'ops.outlets.subtitleOne') : undefined} />

      {list.isPending ? (
        <OutletsSkeleton />
      ) : !list.data ? (
        <SoftCard innerClassName="space-y-3 p-6 text-center" role="alert">
          <p className="type-heading text-text">{t('ops.outlets.loadError')}</p>
          <p className="text-text-2">{errorMessage(t, list.error)}</p>
          <Button onClick={() => list.refetch()}>{t('common.retry')}</Button>
        </SoftCard>
      ) : (
        <Stagger inView={false} className="space-y-8">
          {!online && <Banner tone="warning">{t('ops.outlets.offline')}</Banner>}

          {grouped ? (
            <>
              <StaggerItem>
                <CombinedSales period={period} onPeriod={setPeriod} query={report} currentId={current.id} />
              </StaggerItem>
              <StaggerItem>
                <h2 className="type-heading text-text">{t('ops.outlets.cards.title')}</h2>
                <p className="mb-3 type-meta">{t('ops.outlets.cards.subtitle')}</p>
                <OutletCards outlets={outlets} overview={overview} busy={switching.isPending} switchingId={switching.variables} online={online} onSwitch={goTo} onCopy={setCopyFrom} />
              </StaggerItem>
            </>
          ) : (
            <StaggerItem>
              <GroupExplainer />
            </StaggerItem>
          )}

          <StaggerItem>
            <AddOutletCard />
          </StaggerItem>
        </Stagger>
      )}

      {copyFrom && current && <CopyMenuDialog from={copyFrom} to={current} onClose={() => setCopyFrom(null)} />}
    </section>
  );
}
