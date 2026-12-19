import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '../components/ui/index.js';

export function Fallback() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('common.loading')} className="space-y-3 p-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

/** Wrap a lazy route element so its chunk shows a skeleton while it loads. */
export const page = (el) => <Suspense fallback={<Fallback />}>{el}</Suspense>;
