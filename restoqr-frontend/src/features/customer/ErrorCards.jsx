import { useTranslation } from 'react-i18next';
import { BrandMark } from '../../components/BrandLogo.jsx';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import { Button, EmptyState, Illustration } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';

/**
 * A full-page card for a dead entry. It is its own <main> (the layout's one is not rendered yet) with the headline as the
 * page's h1, and it keeps the language toggle so someone who scanned a broken QR can still read it in the other language.
 */
function ErrorCard({ scene, title, body, action }) {
  return (
    <main className="mx-auto w-full w-customer p-4">
      <div className="flex items-center justify-between">
        <BrandMark size="lg" className="rounded-2xl elevate-soft" />
        <LanguageToggle />
      </div>
      <div className="surface-soft mt-6">
        <EmptyState as="h1" illustration={<Illustration name={scene} />} title={title} body={body} action={action} />
      </div>
    </main>
  );
}

const RetryButton = ({ onRetry }) => {
  const { t } = useTranslation();
  return onRetry ? <Button onClick={onRetry}>{t('common.retry')}</Button> : undefined;
};

/** C-ERR: the table token is wrong, expired, rotated or the table was switched off. A dead QR cannot heal itself, so it gets no retry button; a session that merely ended can (opening the link again starts a new one), and only then is `onRetry` given. */
export function InvalidQr({ onRetry }) {
  const { t } = useTranslation();
  return <ErrorCard scene="qr" title={t('customer.invalidQr.title')} body={t('customer.invalidQr.body')} action={<RetryButton onRetry={onRetry} />} />;
}

/** The restaurant is suspended: nothing can be ordered, and nothing about why is shown. */
export function Unavailable({ onRetry }) {
  const { t } = useTranslation();
  return <ErrorCard scene="plate" title={t('customer.unavailable.title')} body={t('customer.unavailable.body')} action={<RetryButton onRetry={onRetry} />} />;
}

/** A failure that asking again may fix (server hiccup, rate limit, first visit with no signal). */
export function LoadFailed({ error, onRetry }) {
  const { t } = useTranslation();
  return <ErrorCard scene="search" title={t('customer.loadFailed.title')} body={errorMessage(t, error)} action={<Button onClick={onRetry}>{t('common.retry')}</Button>} />;
}
