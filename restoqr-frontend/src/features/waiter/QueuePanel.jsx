import { useState } from 'react';
import { CloudUpload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { tableTitle } from '../../lib/tableTitle.js';
import { Banner, Button, Card, Sheet } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';
import { discardParked, retryParked, useWaiterOutbox } from '../../lib/waiterSenders.js';

function describe(t, row) {
  const m = row.payload?.meta ?? {};
  const table = tableTitle(t, 'waiter.order.table', m.tableLabel ?? '—');
  if (row.type === 'order') return t('waiter.queue.orderRow', { table, count: m.lines?.reduce((n, l) => n + l.qty, 0) ?? row.payload?.items?.length ?? 0 });
  return t('waiter.queue.serveRow', { table, no: m.orderNo ?? '—' });
}

/**
 * Offline work of this waiter (docs/02 §2.2): rows still waiting to sync, and rows the server refused for good
 * (parked: "সিঙ্ক হয়নি"), which the waiter must retry or discard. Nothing is dropped silently.
 */
export default function QueuePanel() {
  const { t } = useTranslation();
  const { pending, failed } = useWaiterOutbox();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(null);
  if (!pending.length && !failed.length) return null;

  return (
    <div className="mb-4 space-y-2">
      {failed.length > 0 && (
        <Banner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => setOpen(true)}>
              {t('offline.review')}
            </Button>
          }
        >
          <strong className="font-medium">{t('offline.failed')}</strong> · {t('waiter.queue.failedHint', { count: failed.length })}
        </Banner>
      )}
      {pending.length > 0 && (
        <Banner tone="warning">
          <ul className="space-y-1">
            {pending.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-2">
                <CloudUpload aria-hidden="true" className="size-5" />
                <span>{describe(t, row)}</span>
                <span className="font-medium">{t('waiter.queue.waiting')}</span>
              </li>
            ))}
          </ul>
        </Banner>
      )}

      <Sheet open={open && failed.length > 0} onClose={() => setOpen(false)} title={t('waiter.queue.title')} variant="dialog">
        <ul className="space-y-3">
          {failed.map((row) => (
            <li key={row.id}>
              <Card>
                <p className="font-medium">{describe(t, row)}</p>
                {row.type === 'order' && (
                  <ul className="mt-1 text-text-2">
                    {(row.payload.meta?.lines ?? []).map((l, i) => (
                      <li key={i}>{l.variant ? t('waiter.queue.lineVariant', { qty: l.qty, name: l.name, variant: l.variant }) : t('waiter.queue.line', { qty: l.qty, name: l.name })}</li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-danger">{errorMessage(t, { code: row.error?.code })}</p>
                {confirming === row.id ? (
                  <div className="mt-3">
                    <p className="text-text-2">{t('waiter.queue.discardWarn')}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button variant="danger" onClick={() => discardParked(row.id).then(() => setConfirming(null))}>
                        {t('offline.discard')}
                      </Button>
                      <Button variant="secondary" onClick={() => setConfirming(null)}>
                        {t('common.cancel')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => retryParked(row.id)}>
                      {t('common.retry')}
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirming(row.id)}>
                      {t('offline.discard')}
                    </Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}
