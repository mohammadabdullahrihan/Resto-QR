import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSocketStore } from '../stores/socketStore.js';
import { useOnline } from '../lib/syncQueue.js';
import { LIVE_POLL_MS } from '../lib/livePoll.js';
import { queryClient } from '../lib/queryClient.js';
import { useNow } from '../lib/useNow.js';
import { Button } from './ui/index.js';

// Shown while the screens are kept fresh by polling (06 D104): either this build has no socket ('polling', calm tone) or the
// socket is down ('down', warning tone). It says how often the lists refresh, when they last did, and has a refresh button for
// anyone who does not want to wait. Only while the device is otherwise online. The role="status" wrapper stays mounted so the
// change is announced.
export default function SocketStrip() {
  const { t } = useTranslation();
  const status = useSocketStore((s) => s.status);
  const online = useOnline();
  const show = (status === 'down' || status === 'polling') && online;
  const [lastSync, setLastSync] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const now = useNow(5000);

  useEffect(
    () =>
      queryClient.getQueryCache().subscribe((e) => {
        if (e.type === 'updated' && e.action.type === 'success') setLastSync(Date.now());
      }),
    [],
  );

  async function refresh() {
    setBusy(true);
    try {
      await queryClient.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }

  const seconds = Math.max(0, Math.round((now - lastSync) / 1000));
  const age = seconds < 60 ? t('live.updatedSec', { count: seconds }) : t('live.updatedMin', { count: Math.floor(seconds / 60) });
  const down = status === 'down';
  return (
    <div role="status">
      {show && (
        <div className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-sm font-medium ${down ? 'bg-danger-bg text-danger' : 'bg-surface-2 text-text-2'}`}>
          {down ? <WifiOff aria-hidden="true" className="size-4" /> : <RefreshCw aria-hidden="true" className="size-4" />}
          <span>{t(down ? 'live.down' : 'live.polling', { seconds: LIVE_POLL_MS / 1000 })}</span>
          <span className="text-text-3">{age}</span>
          <Button variant="secondary" loading={busy} onClick={refresh}>
            {t('live.refresh')}
          </Button>
        </div>
      )}
    </div>
  );
}
