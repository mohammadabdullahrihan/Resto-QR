import { LoadingStatus, Skeleton } from '../../components/ui/index.js';

/** Loading placeholder shaped like an order / call card (strip, title, chips, total, action row), so nothing jumps when the data lands. */
export function CardSkeleton({ actions = true }) {
  return (
    <div aria-hidden="true" className="surface-card flex overflow-hidden">
      <div className="w-2 shrink-0 bg-skeleton" />
      <div className="flex-1 space-y-3 p-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-6 w-16 rounded-full" />
          <Skeleton className="ml-auto h-8 w-24 rounded-full" />
        </div>
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-8 w-20" />
        </div>
        {actions && (
          <div className="flex gap-2 pt-1">
            <Skeleton className="h-12 w-28" />
            <Skeleton className="h-12 flex-1" />
          </div>
        )}
      </div>
    </div>
  );
}

export function CardSkeletonList({ rows = 3, actions = true }) {
  return (
    <LoadingStatus className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <CardSkeleton key={i} actions={actions} />
      ))}
    </LoadingStatus>
  );
}

/** Table tiles while the tables and sessions load. */
export function TileSkeletonGrid({ count = 8 }) {
  return (
    <LoadingStatus className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-32 w-full rounded-2xl" />
      ))}
    </LoadingStatus>
  );
}
