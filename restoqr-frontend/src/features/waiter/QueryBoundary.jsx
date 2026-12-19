import { useTranslation } from 'react-i18next';
import { Banner, Button, SkeletonList } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';
import { isOffline } from './isOffline.js';
import OfflineNotice from './OfflineNotice.jsx';

/**
 * The loading / error / empty states every data list needs (docs/02 §2.4): a skeleton while the first answer is
 * pending, a recoverable error banner with Retry that keeps stale rows visible, and the empty state.
 * With no connection the "no internet" banner goes above the cached rows; with nothing cached it stands alone
 * (an empty state would claim "no orders" when we simply do not know).
 */
export default function QueryBoundary({ query, isEmpty, empty, rows = 3, children }) {
  const { t } = useTranslation();
  const { data } = query;
  const offline = isOffline(query);
  const banner = offline ? (
    <OfflineNotice query={query} className="mb-3" />
  ) : (
    query.isError && (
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
    )
  );
  if (data === undefined) return query.isError || offline ? banner : <SkeletonList rows={rows} rowClassName="h-24" />;
  return (
    <>
      {banner}
      {isEmpty(data) ? empty : children(data)}
    </>
  );
}
