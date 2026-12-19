import { WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSocketStore } from '../stores/socketStore.js';
import { useOnline } from '../lib/syncQueue.js';

// Shown while the live connection is down (and the device is otherwise online), so staff know new
// orders may not appear by themselves. The data re-syncs on reconnect. The role="status" wrapper stays
// mounted so the change is announced.
export default function SocketStrip() {
  const { t } = useTranslation();
  const status = useSocketStore((s) => s.status);
  const online = useOnline();
  const down = status === 'down' && online;
  return (
    <div role="status">
      {down && (
        <div className="flex items-center justify-center gap-2 bg-danger-bg px-4 py-2 text-sm font-medium text-danger">
          <WifiOff aria-hidden="true" className="size-4" />
          {t('live.down')}
        </div>
      )}
    </div>
  );
}
