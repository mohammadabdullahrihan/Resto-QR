import { useTranslation } from 'react-i18next';
import { Banner, Button, SkeletonList } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';

/**
 * The loading / error / empty states every data list needs (docs/02 §2.4): a skeleton while the first answer is
 * pending, a recoverable error banner with Retry that keeps stale rows visible, and the empty state.
 */
export default function QueryBoundary({ query, isEmpty, empty, rows = 3, children }) {
  const { t } = useTranslation();
  const { data } = query;
  const banner = query.isError && (
    <Banner
      tone="danger"
      className="mb-3"
      action={
        <Button variant="secondary" onClick={() => query.refetch()}>
          {t('common.retry')}
        </Button>
      }
    >
      {errorMessage(t, query.error)}
    </Banner>
  );
  if (data === undefined) return query.isError ? banner : <SkeletonList rows={rows} rowClassName="h-24" />;
  return (
    <>
      {banner}
      {isEmpty(data) ? empty : children(data)}
    </>
  );
}
