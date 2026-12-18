import { useTranslation } from 'react-i18next';
import { useOnline, usePendingCount } from '../lib/syncQueue.js';

// Staff UIs always show connection state and unsynced work, so nobody assumes an order was sent.
export default function OfflineBadge() {
  const { t } = useTranslation();
  const online = useOnline();
  const pending = usePendingCount();
  if (online && pending === 0) return null;
  return (
    <div role="status" className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
      {!online && `${t('offline.offline')}`}
      {!online && pending > 0 && ', '}
      {pending > 0 && t('offline.pending', { count: pending })}
    </div>
  );
}
