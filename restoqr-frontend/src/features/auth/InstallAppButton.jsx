import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import Area from '../../components/Area.jsx';
import { Button } from '../../components/ui/index.js';
import { canInstall, dismissInstall, promptInstall, usePwaStore } from '../../lib/pwa.js';
import { useAuthStore } from '../../stores/authStore.js';

function Content() {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('auth.pwa.installTitle')} className="flex flex-wrap items-center gap-1">
      <Button variant="secondary" onClick={() => promptInstall()}>
        <Download aria-hidden="true" className="size-5" />
        {t('auth.pwa.install')}
      </Button>
      <Button variant="ghost" onClick={dismissInstall}>
        {t('auth.pwa.notNow')}
      </Button>
    </div>
  );
}

/**
 * "Install the app" for staff (waiter/kitchen/cashier/admin tablets). Renders nothing for customers (no staff
 * session), when the browser has not offered installation, when already installed, or for two weeks after "Not now".
 * Mount it in the staff header. Its strings (auth area) load only when it actually shows.
 */
export default function InstallAppButton() {
  const staff = useAuthStore((s) => Boolean(s.user));
  const show = usePwaStore((s) => canInstall(s));
  if (!staff || !show) return null;
  return (
    <Suspense fallback={null}>
      <Area name="auth">
        <Content />
      </Area>
    </Suspense>
  );
}
