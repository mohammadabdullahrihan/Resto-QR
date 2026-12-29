import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { ScanLine } from 'lucide-react';
import Area from '../../components/Area.jsx';
import { Button } from '../../components/ui/index.js';
import { useGuestInstall } from './guestInstall.js';

function Card({ install, dismiss }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t('customer.install.title')} className="flex items-center gap-3 rounded-3xl border border-brand-edge bg-brand-soft p-4 motion-safe:animate-pop-in">
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-surface text-primary elevate-sm">
        <ScanLine className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-text">{t('customer.install.title')}</p>
        <p className="text-sm text-text-2">{t('customer.install.body')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={install}>
            {t('customer.install.action')}
          </Button>
          <Button variant="ghost" onClick={dismiss}>
            {t('customer.install.later')}
          </Button>
        </div>
      </div>
    </section>
  );
}

/**
 * "Keep RestoQR as an app: next time open it and scan the table's QR" (D99). Shows nothing unless the browser offered installation
 * (Chrome on Android), the app is not installed yet and the guest has not just said "not now"; its strings load only then.
 */
export default function InstallCard() {
  const { available, install, dismiss } = useGuestInstall();
  if (!available) return null;
  return (
    <Suspense fallback={null}>
      <Area name="customerScan">
        <Card install={install} dismiss={dismiss} />
      </Area>
    </Suspense>
  );
}
