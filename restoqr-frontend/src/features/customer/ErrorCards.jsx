import { useTranslation } from 'react-i18next';
import { QrCode, ServerCrash, Store } from 'lucide-react';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import { Button, Card } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';

/**
 * A full-page card for a dead entry. It is its own <main> (the layout's one is not rendered yet) with the headline as the
 * page's h1, and it keeps the language toggle so someone who scanned a broken QR can still read it in the other language.
 */
function ErrorCard({ icon: Icon, title, body, action }) {
  return (
    <main className="mx-auto w-full w-customer p-4">
      <div className="flex justify-end">
        <LanguageToggle />
      </div>
      <Card className="mt-4">
        <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
          <Icon aria-hidden="true" className="size-12 text-text-3" />
          <h1 className="text-lg font-medium text-text">{title}</h1>
          {body && <p className="text-text-2">{body}</p>}
          {action && <div className="mt-2">{action}</div>}
        </div>
      </Card>
    </main>
  );
}

/** C-ERR: the table token is wrong, expired, rotated or the table was switched off. There is no retry: it cannot heal itself. */
export function InvalidQr() {
  const { t } = useTranslation();
  return <ErrorCard icon={QrCode} title={t('customer.invalidQr.title')} body={t('customer.invalidQr.body')} />;
}

/** The restaurant is suspended: nothing can be ordered, and nothing about why is shown. */
export function Unavailable() {
  const { t } = useTranslation();
  return <ErrorCard icon={Store} title={t('customer.unavailable.title')} body={t('customer.unavailable.body')} />;
}

/** A failure that asking again may fix (server hiccup, rate limit, first visit with no signal). */
export function LoadFailed({ error, onRetry }) {
  const { t } = useTranslation();
  return <ErrorCard icon={ServerCrash} title={t('customer.loadFailed.title')} body={errorMessage(t, error)} action={<Button onClick={onRetry}>{t('common.retry')}</Button>} />;
}
