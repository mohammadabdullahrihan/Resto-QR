import { useTranslation } from 'react-i18next';
import { formatTaka } from '../../../lib/money.js';
import { errorMessage } from '../../../lib/errors.js';
import { Banner, Button, cx } from '../../../components/ui/index.js';

/** Recoverable error (02 §2.4): inline banner with Retry; whatever was on screen stays. */
export function QueryError({ error, onRetry, className }) {
  const { t } = useTranslation();
  return (
    <Banner
      tone="danger"
      className={className}
      action={
        onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            {t('common.retry')}
          </Button>
        )
      }
    >
      {errorMessage(t, error)}
    </Banner>
  );
}

/** A net figure can be negative (a day with more refunds than sales); <Money> only takes 0 or more. */
export function SignedMoney({ paisa, className }) {
  const negative = paisa < 0;
  return (
    <span className={cx('tabular-nums', negative && 'text-danger', className)}>
      {negative ? '\u2212' : ''}
      {formatTaka(Math.abs(paisa))}
    </span>
  );
}

/** "Load more" under a cursor-paginated list. */
export function LoadMore({ query }) {
  const { t } = useTranslation();
  if (!query.hasNextPage) return null;
  return (
    <div className="mt-4 flex justify-center">
      <Button variant="secondary" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
        {t('common.moreItems')}
      </Button>
    </div>
  );
}
