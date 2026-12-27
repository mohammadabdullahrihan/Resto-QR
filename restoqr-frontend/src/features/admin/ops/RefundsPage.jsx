import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Clock, Undo2, XCircle } from 'lucide-react';
import ApproverPinModal from '../../../components/ApproverPinModal.jsx';
import PageHeader from '../../../components/PageHeader.jsx';
import { useAuthStore } from '../../../stores/authStore.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useNow } from '../../../lib/useNow.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorCode, errorMessage } from '../../../lib/errors.js';
import { Avatar, Badge, Banner, Button, EmptyState, Illustration, PriceTag, TabPanel, Tabs, toast } from '../../../components/ui/index.js';
import { AnimatedList, ListItem } from '../../../components/staff/AnimatedList.jsx';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { RowsSkeleton } from '../../../components/staff/Skeletons.jsx';
import { IconBadge } from '../tiles.jsx';
import { itemsOf, useDecideRefund, useOrderBrief, usePendingRefundCount, useRefunds, useUserDirectory } from './api.js';
import { ageLabel } from './helpers.js';
import { LoadMore, QueryError } from './parts.jsx';

const TABS = ['requested', 'approved', 'denied'];

const STATE = {
  requested: { Icon: Clock, tone: 'warning' },
  approved: { Icon: CheckCircle2, tone: 'success' },
  denied: { Icon: XCircle, tone: 'danger' },
};

function StateChip({ status }) {
  const { t } = useTranslation();
  const { Icon, tone } = STATE[status];
  return (
    <Badge tone={tone} icon={Icon}>
      {t(`ops.refunds.state.${status}`)}
    </Badge>
  );
}

function RefundCard({ refund, names, now, canAct, onDecide }) {
  const { t } = useTranslation();
  const order = useOrderBrief(refund.orderId);
  const who = (id) => names.get(id) ?? t('ops.refunds.unknownStaff');
  const pending = refund.status === 'requested';
  const requester = who(refund.requestedBy);
  const decider = refund.decidedBy ? who(refund.decidedBy) : t('ops.refunds.unknownStaff');

  return (
    <ListItem>
      <SoftCard innerClassName="space-y-3 p-4">
        <div className="flex flex-wrap items-start gap-3">
          <IconBadge icon={Undo2} tone={STATE[refund.status].tone} />
          <div className="min-w-0 flex-1 basis-40">
            <p id={`refund-${refund.id}`} className="type-subheading">
              {order.data ? t('ops.refunds.order', { no: order.data.orderNo }) : t('ops.refunds.orderUnknown')}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{t(`ops.refunds.reasons.${refund.reasonCode}`)}</Badge>
              <StateChip status={refund.status} />
            </p>
          </div>
          <PriceTag paisa={refund.amount} size="lg" />
        </div>
        {refund.note && <p className="rounded-xl bg-surface-2 p-3 text-text">{refund.note}</p>}
        <div className="space-y-1 text-sm text-text-2">
          <p className="flex items-center gap-2">
            <Avatar name={requester} size="sm" />
            <span>
              {t('ops.refunds.requestedBy', { name: requester })} · {formatDateTime(refund.requestedAt)} · {ageLabel(t, refund.requestedAt, now)}
            </span>
          </p>
          {!pending && (
            <p className="flex items-center gap-2">
              <Avatar name={decider} size="sm" />
              <span>
                {t('ops.refunds.decidedBy', { name: decider })} · {formatDateTime(refund.decidedAt)}
                {refund.decisionNote ? ` · ${refund.decisionNote}` : ''}
              </span>
            </p>
          )}
        </div>
        {pending && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border-soft pt-3">
            <Button variant="secondary" size="lg" disabled={!canAct} aria-describedby={`refund-${refund.id}`} onClick={() => onDecide(refund, 'denied')}>
              {t('ops.refunds.deny')}
            </Button>
            <Button size="lg" disabled={!canAct} aria-describedby={`refund-${refund.id}`} onClick={() => onDecide(refund, 'approved')}>
              {t('ops.refunds.approve')}
            </Button>
          </div>
        )}
      </SoftCard>
    </ListItem>
  );
}

export default function RefundsPage() {
  const { t } = useTranslation();
  const userId = useAuthStore((s) => s.user?.id);
  const online = useOnline();
  const now = useNow(60_000);
  const [tab, setTab] = useState('requested');
  const [target, setTarget] = useState(null); // { refund, decision }

  const list = useRefunds(tab);
  const pendingCount = usePendingRefundCount();
  const directory = useUserDirectory();
  const decide = useDecideRefund();

  const rows = itemsOf(list);
  const names = new Map((directory.data ?? []).map((u) => [u.id, u.name]));
  const decision = target?.decision;

  async function submit({ approverId, pin, note }) {
    try {
      await decide.mutateAsync({ id: target.refund.id, decision, approverId, pin, note });
    } catch (err) {
      // Someone else decided it first: not a PIN problem, so close the dialog and show the fresh list.
      if (errorCode(err) === 'REFUND_STATE_INVALID') {
        setTarget(null);
        toast.error(errorMessage(t, err));
        return;
      }
      throw err; // the modal maps it (wrong PIN, locked, self-approval, over-refund …)
    }
    toast.success(t(decision === 'approved' ? 'ops.refunds.approvedToast' : 'ops.refunds.deniedToast'));
    setTarget(null);
  }

  const tabs = TABS.map((id) => ({ id, label: t(`ops.refunds.tab.${id}`), badge: id === 'requested' ? pendingCount.data?.count : undefined }));

  return (
    <section>
      <PageHeader title={t('ops.refunds.title')} subtitle={t('ops.refunds.subtitle')} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} label={t('ops.refunds.title')} />

      <TabPanel id={tab} className="mt-4">
        {!online && (
          <Banner tone="warning" className="mb-4">
            {t('offline.needsInternet')}
          </Banner>
        )}
        {list.isError && <QueryError className="mb-4" error={list.error} onRetry={() => list.refetch()} />}

        {list.isPending ? (
          <RowsSkeleton rows={3} lead={false} />
        ) : rows.length === 0 ? (
          !list.isError && <EmptyState illustration={<Illustration name="receipt" />} boxed title={t(`ops.refunds.empty.${tab}`)} />
        ) : (
          <AnimatedList className="space-y-4">
            {rows.map((r) => (
              <RefundCard key={r.id} refund={r} names={names} now={now} canAct={online} onDecide={(refund, d) => setTarget({ refund, decision: d })} />
            ))}
          </AnimatedList>
        )}
        <LoadMore query={list} />
      </TabPanel>

      <ApproverPinModal
        open={!!target}
        onClose={() => setTarget(null)}
        title={decision === 'denied' ? t('ops.refunds.denyTitle') : t('ops.refunds.approveTitle')}
        confirmLabel={decision === 'denied' ? t('ops.refunds.deny') : t('ops.refunds.approve')}
        defaultApproverId={userId}
        noteRequired={decision === 'denied'}
        onSubmit={submit}
      />
    </section>
  );
}
