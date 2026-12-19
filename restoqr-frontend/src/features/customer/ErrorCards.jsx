import { useTranslation } from 'react-i18next';
import { QrCode, ServerCrash, Store } from 'lucide-react';
import { Button, Card, EmptyState } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';

/** C-ERR: the table token is wrong, expired, rotated or the table was switched off. There is no retry: it cannot heal itself. */
export function InvalidQr() {
  const { t } = useTranslation();
  return (
    <Card className="mx-auto mt-10 w-customer">
      <EmptyState icon={QrCode} title={t('customer.invalidQr.title')} body={t('customer.invalidQr.body')} />
    </Card>
  );
}

/** The restaurant is suspended: nothing can be ordered, and nothing about why is shown. */
export function Unavailable() {
  const { t } = useTranslation();
  return (
    <Card className="mx-auto mt-10 w-customer">
      <EmptyState icon={Store} title={t('customer.unavailable.title')} body={t('customer.unavailable.body')} />
    </Card>
  );
}

/** A failure that asking again may fix (server hiccup, rate limit, first visit with no signal). */
export function LoadFailed({ error, onRetry }) {
  const { t } = useTranslation();
  return (
    <Card className="mx-auto mt-10 w-customer">
      <EmptyState
        icon={ServerCrash}
        title={t('customer.loadFailed.title')}
        body={errorMessage(t, error)}
        action={<Button onClick={onRetry}>{t('common.retry')}</Button>}
      />
    </Card>
  );
}
