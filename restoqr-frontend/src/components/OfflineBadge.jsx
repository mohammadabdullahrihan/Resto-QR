import { useTranslation } from 'react-i18next';
import { useOnline, usePendingCount } from '../lib/syncQueue.js';
import { useAuthStore } from '../stores/authStore.js';

// Staff UIs always show connection state and unsynced work, so nobody assumes an order was sent.
export default function OfflineBadge() {
  const { t } = useTranslation();
  const online = useOnline();
  const pending = usePendingCount();
  const offlineSession = useAuthStore((s) => s.status === 'authenticated_offline');
  const offline = !online || offlineSession;
  if (!offline && pending === 0) return null;
  return (
    <div role="status" className="rounded-full bg-warning-bg px-3 py-1 text-sm font-medium text-warning">
      {offline && t('offline.offline')}
      {offline && pending > 0 && ', '}
      {pending > 0 && t('offline.pending', { count: pending })}
    </div>
  );
}
