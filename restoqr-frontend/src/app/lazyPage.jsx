import { Suspense } from 'react';
import { LoadingStatus, Skeleton } from '../components/ui/index.js';

export function Fallback() {
  return (
    <LoadingStatus className="space-y-3 p-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-24 w-full" />
    </LoadingStatus>
  );
}

/** Wrap a lazy route element so its chunk shows a skeleton while it loads. */
export const page = (el) => <Suspense fallback={<Fallback />}>{el}</Suspense>;
