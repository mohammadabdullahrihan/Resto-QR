import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Undo2 } from 'lucide-react';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Badge, Money } from '../../../components/ui/index.js';
import { formatDateTime } from '../../../lib/format.js';
import { IconBadge } from '../../admin/tiles.jsx';
import { LoadMore } from '../../admin/ops/parts.jsx';
import { useViewPages } from './api.js';
import { Filters, Nothing, Pane } from './shared.jsx';

const TONE = { requested: 'warning', approved: 'success', denied: 'danger' };

/** Refund requests and what became of them. Deciding one needs a manager's or owner's PIN, so it is done in the restaurant's own screens, never here. */
export default function RefundsTab({ id }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  const query = useViewPages(id, 'refunds', { status });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <Filters
        label={t('super.view.refunds.filter')}
        value={status}
        onChange={setStatus}
        options={[['', t('super.view.all')], ...['requested', 'approved', 'denied'].map((k) => [k, t(`ops.refunds.state.${k}`)])]}
      />
      <Pane query={query}>
        {() =>
          items.length === 0 ? (
            <Nothing art="receipt" title={t('super.view.refunds.empty')} />
          ) : (
            <>
              <ul className="grid gap-4 md:grid-cols-2">
                {items.map((r) => (
                  <li key={r.id}>
                    <SoftCard lift className="h-full" innerClassName="flex h-full items-start gap-4 p-4">
                      <IconBadge icon={Undo2} tone={TONE[r.status]} size="lg" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="flex flex-wrap items-center justify-between gap-2">
                          <Money paisa={r.amount} className="text-xl font-bold text-text" />
                          <Badge tone={TONE[r.status]} dot>
                            {t(`ops.refunds.state.${r.status}`)}
                          </Badge>
                        </p>
                        <p className="text-base text-text">{t(`ops.refunds.reasons.${r.reasonCode}`, { defaultValue: r.reasonCode })}</p>
                        {r.note && <p className="break-words text-sm text-text-2">{r.note}</p>}
                        <p className="text-sm text-text-2">{formatDateTime(r.decidedAt ?? r.requestedAt)}</p>
                      </div>
                    </SoftCard>
                  </li>
                ))}
              </ul>
              <LoadMore query={query} />
            </>
          )
        }
      </Pane>
    </>
  );
}
