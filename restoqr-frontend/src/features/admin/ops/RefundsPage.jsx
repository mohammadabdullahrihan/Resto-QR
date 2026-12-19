import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import ApproverPinModal from '../../../components/ApproverPinModal.jsx';
import PageHeader from '../../../components/PageHeader.jsx';
import { useAuthStore } from '../../../stores/authStore.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useNow } from '../../../lib/useNow.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorCode, errorMessage } from '../../../lib/errors.js';
import { Banner, Button, Card, cx, EmptyState, Money, SkeletonList, TabPanel, Tabs, toast } from '../../../components/ui/index.js';
import { itemsOf, useDecideRefund, useOrderBrief, usePendingRefundCount, useRefunds, useUserDirectory } from './api.js';
import { ageLabel } from './helpers.js';
import { LoadMore, QueryError } from './parts.jsx';

const TABS = ['requested', 'approved', 'denied'];

const STATE = {
  requested: { Icon: Clock, tone: 'bg-warning-bg text-warning' },
  approved: { Icon: CheckCircle2, tone: 'bg-success-bg text-success' },
  denied: { Icon: XCircle, tone: 'bg-danger-bg text-danger' },
};

function StateChip({ status }) {
  const { t } = useTranslation();
  const { Icon, tone } = STATE[status];
  return (
    <span className={cx('inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium', tone)}>
      <Icon aria-hidden="true" className="size-4" />
      {t(`ops.refunds.state.${status}`)}
    </span>
  );
}

function RefundCard({ refund, names, now, canAct, onDecide }) {
  const { t } = useTranslation();
  const order = useOrderBrief(refund.orderId);
  const who = (id) => names.get(id) ?? t('ops.refunds.unknownStaff');
  const pending = refund.status === 'requested';

  return (
    <Card as="li" className="space-y-2">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-lg font-medium">{order.data ? t('ops.refunds.order', { no: order.data.orderNo }) : t('ops.refunds.orderUnknown')}</p>
          <p className="text-text-2">{t(`ops.refunds.reasons.${refund.reasonCode}`)}</p>
        </div>
        <p className="text-xl font-bold">
          <Money paisa={refund.amount} />
        </p>
      </div>
      {refund.note && <p className="text-text">{refund.note}</p>}
      <p className="text-sm text-text-2">
        {t('ops.refunds.requestedBy', { name: who(refund.requestedBy) })} · {formatDateTime(refund.requestedAt)} · {ageLabel(t, refund.requestedAt, now)}
      </p>
      {!pending && (
        <p className="text-sm text-text-2">
          {t('ops.refunds.decidedBy', { name: refund.decidedBy ? who(refund.decidedBy) : t('ops.refunds.unknownStaff') })} · {formatDateTime(refund.decidedAt)}
          {refund.decisionNote ? ` · ${refund.decisionNote}` : ''}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <StateChip status={refund.status} />
        {pending && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="secondary" size="lg" disabled={!canAct} onClick={() => onDecide(refund, 'denied')}>
              {t('ops.refunds.deny')}
            </Button>
            <Button size="lg" disabled={!canAct} onClick={() => onDecide(refund, 'approved')}>
              {t('ops.refunds.approve')}
            </Button>
          </div>
        )}
      </div>
    </Card>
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
          <SkeletonList rows={3} rowClassName="h-24" />
        ) : rows.length === 0 ? (
          !list.isError && <EmptyState title={t(`ops.refunds.empty.${tab}`)} />
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <RefundCard key={r.id} refund={r} names={names} now={now} canAct={online} onDecide={(refund, d) => setTarget({ refund, decision: d })} />
            ))}
          </ul>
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
