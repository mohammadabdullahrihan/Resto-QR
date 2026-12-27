import { useTranslation } from 'react-i18next';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { formatDateTime } from '../../../lib/format.js';
import { ActionBadge, Actor, Summary } from '../../admin/ops/AuditPage.jsx';
import { LoadMore } from '../../admin/ops/parts.jsx';
import { useViewPages } from './api.js';
import { Nothing, Pane } from './shared.jsx';

/** Who changed what and when inside that restaurant, newest first. */
export default function AuditTab({ id }) {
  const { t } = useTranslation();
  const query = useViewPages(id, 'audit');
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Pane query={query} rows={4}>
      {() =>
        items.length === 0 ? (
          <Nothing art="audit" title={t('ops.audit.empty')} />
        ) : (
          <>
            <ul className="space-y-3">
              {items.map((row) => (
                <li key={row.id}>
                  <SoftCard innerClassName="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 md:p-4">
                    <ActionBadge action={row.action} />
                    <Actor row={row} />
                    <span className="min-w-0 flex-1 break-words text-sm">
                      <Summary row={row} />
                    </span>
                    <time dateTime={row.createdAt} className="text-sm tabular-nums text-text-2">
                      {formatDateTime(row.createdAt)}
                    </time>
                  </SoftCard>
                </li>
              ))}
            </ul>
            <LoadMore query={query} />
          </>
        )
      }
    </Pane>
  );
}
