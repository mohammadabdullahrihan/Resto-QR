import { useTranslation } from 'react-i18next';
import { Banner, Button } from '../../components/ui/index.js';
import { isOffline } from './isOffline.js';

/** "No internet" above content that may come from the cache. Renders nothing while the query is not offline. */
export default function OfflineNotice({ query, className }) {
  const { t } = useTranslation();
  if (!isOffline(query)) return null;
  return (
    <Banner
      tone="warning"
      className={className}
      action={
        <Button variant="secondary" onClick={() => query.refetch()}>
          {t('common.retry')}
        </Button>
      }
    >
      {t('errors.NETWORK')}
    </Banner>
  );
}
