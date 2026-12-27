import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';
import { Button, buttonClass, IconTile } from '../../components/ui/index.js';
import AuthShell from './AuthShell.jsx';
import { safePath } from './safePath.js';

/**
 * `/offline`: where lib/pwa.js sends the user when a screen's code cannot be fetched with no connection. The app
 * shell itself comes from the service worker's precache, so this page works with no network at all.
 */
export default function OfflinePage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const from = safePath(params.get('from'));
  return (
    <AuthShell home={false} title={t('auth.offline.title')} intro={t('auth.offline.body')}>
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-warning-bg">
          <IconTile icon={WifiOff} tone="warning" size="lg" />
        </span>
        <Button size="lg" className="w-full" onClick={() => window.location.assign(from)}>
          {t('auth.offline.retry')}
        </Button>
        <Link to="/" className={buttonClass({ variant: 'ghost' })}>
          {t('common.home')}
        </Link>
      </div>
    </AuthShell>
  );
}
