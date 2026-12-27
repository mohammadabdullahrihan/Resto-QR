import { cx, LoadingStatus, Skeleton } from '../ui/index.js';

// Loading placeholders shaped like the screens they stand in for, so the page does not jump when the data lands. Every block is
// aria-hidden (Skeleton); the wrapper announces "loading" once (LoadingStatus). The shimmer stops under reduced motion (index.css).

/** A form: `fields` label+input pairs (a `tall` one is a textarea) in the same card the real form sits in. */
export function FormSkeleton({ fields = 4, tall = 1, className }) {
  return (
    <LoadingStatus className={cx('surface-card space-y-5 p-5', className)}>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className={cx('w-full', i === tall ? 'h-24' : 'h-12')} />
        </div>
      ))}
      <Skeleton className="h-12 w-36" />
    </LoadingStatus>
  );
}

/** Settings-like screen: two columns of titled cards, each with a few fields. */
export function CardsFormSkeleton({ className }) {
  return (
    <LoadingStatus className={cx('grid max-w-5xl gap-6 lg:grid-cols-2', className)}>
      {[3, 2].map((n, c) => (
        <div key={c} className="surface-card space-y-4 p-5">
          <div className="flex items-center gap-3">
            <Skeleton className="size-12 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
          </div>
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-12 w-full" />
            </div>
          ))}
        </div>
      ))}
    </LoadingStatus>
  );
}

/** A list of rows with a leading picture or tile, two text lines and a trailing control. */
export function RowsSkeleton({ rows = 5, lead = true, className }) {
  return (
    <LoadingStatus className={className ?? 'space-y-3'}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="surface-flat flex items-center gap-4 p-3">
          {lead && <Skeleton className="size-16 shrink-0 rounded-2xl" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-2/5" />
            <Skeleton className="h-4 w-1/4" />
          </div>
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
      ))}
    </LoadingStatus>
  );
}

/** Headline figure cards (a label over a number), as many as `count`. */
export function KpiSkeleton({ count = 4, className }) {
  return (
    <LoadingStatus className={cx('grid grid-cols-2 gap-3 sm:grid-cols-4', className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="surface-flat space-y-3 p-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-20" />
        </div>
      ))}
    </LoadingStatus>
  );
}

/** A grid of image cards (dish photo, name, price). */
export function PhotoCardsSkeleton({ count = 6, className }) {
  return (
    <LoadingStatus className={cx('grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6', className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="surface-flat overflow-hidden">
          <Skeleton className="aspect-square w-full rounded-none" />
          <div className="space-y-2 p-3">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
      ))}
    </LoadingStatus>
  );
}

/** The menu screen: the category cards on the left, the chosen category's heading and dish rows on the right. */
export function MenuSkeleton() {
  return (
    <LoadingStatus className="grid gap-4 lg:grid-cols-3 lg:items-start">
      <div aria-hidden="true" className="flex gap-3 overflow-hidden lg:col-span-1 lg:block lg:space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="surface-flat flex w-64 shrink-0 items-center gap-3 p-3 lg:w-auto">
            <Skeleton className="size-12 shrink-0 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-4 w-16" />
            </div>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="min-w-0 space-y-3 lg:col-span-2">
        <div className="mb-4 flex items-center gap-4">
          <Skeleton className="size-16 shrink-0 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-20" />
          </div>
          <Skeleton className="hidden h-12 w-36 sm:block" />
        </div>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="surface-flat flex items-center gap-4 p-3">
            <Skeleton className="size-20 shrink-0 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-3/5" />
              <Skeleton className="h-4 w-1/4" />
            </div>
            <Skeleton className="h-8 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </LoadingStatus>
  );
}

/** The item editor: the form card (names, price, variants) and, from lg, the photo card beside it. */
export function EditorSkeleton() {
  return (
    <LoadingStatus className="grid max-w-5xl gap-6 lg:grid-cols-3 lg:items-start">
      <div aria-hidden="true" className="surface-card space-y-3 p-4 lg:col-start-3 lg:row-start-1">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="aspect-video w-full rounded-2xl" />
      </div>
      <div aria-hidden="true" className="surface-card space-y-5 p-5 lg:col-span-2 lg:row-start-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className={i === 2 ? 'h-24 w-full' : 'h-12 w-full'} />
          </div>
        ))}
      </div>
    </LoadingStatus>
  );
}

/** The table cards: number tile, chip and seats, the QR square, and the action row. */
export function TileCardsSkeleton({ count = 4 }) {
  return (
    <LoadingStatus className="grid gap-4 lg:grid-cols-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="surface-flat overflow-hidden">
          <div className="flex items-start gap-3 p-4">
            <Skeleton className="size-14 shrink-0 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="size-24 shrink-0 rounded-2xl" />
          </div>
          <div className="flex gap-2 border-t border-border-soft p-3">
            <Skeleton className="h-11 w-24" />
            <Skeleton className="h-11 w-24" />
          </div>
        </div>
      ))}
    </LoadingStatus>
  );
}
