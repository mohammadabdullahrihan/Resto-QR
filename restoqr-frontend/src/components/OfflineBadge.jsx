import { useTranslation } from 'react-i18next';
import { useOnline, usePendingCount } from '../lib/syncQueue.js';
import { useAuthStore } from '../stores/authStore.js';

// Staff UIs always show connection state and unsynced work, so nobody assumes an order was sent.
// The role="status" wrapper is always mounted and only its content changes: a live region that appears
// together with its text is often not announced.
export default function OfflineBadge() {
  const { t } = useTranslation();
  const online = useOnline();
  const pending = usePendingCount();
  const offlineSession = useAuthStore((s) => s.status === 'authenticated_offline');
  const offline = !online || offlineSession;
  const show = offline || pending > 0;
  return (
    <div role="status">
      {show && (
        <span className="block rounded-full bg-warning-bg px-3 py-1 text-sm font-medium text-warning">
          {offline && t('offline.offline')}
          {offline && pending > 0 && ', '}
          {pending > 0 && t('offline.pending', { count: pending })}
        </span>
      )}
    </div>
  );
}
