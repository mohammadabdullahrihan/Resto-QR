import { LoadingStatus, Skeleton } from '../../components/ui/index.js';

// What shows while a public page's code or strings load (and while the session is checked): the shape of the real thing, in the site's own
// width, so nothing jumps when it arrives. Kept tiny and free of marketing strings: the router imports it before the site's chunk is loaded.

function PageBlocks() {
  return (
    <div className="mx-auto w-site px-4 py-16 md:px-6 md:py-24">
      <Skeleton className="h-12 w-3/4 md:w-1/2" />
      <Skeleton className="mt-4 h-5 w-full md:w-2/5" />
      <Skeleton className="mt-2 h-5 w-2/3 md:w-1/3" />
      <div className="mt-12 grid gap-6 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-56 w-full rounded-3xl" />
        ))}
      </div>
    </div>
  );
}

/** A page inside the site frame (the frame is already on screen): between two public pages. */
export function PageSkeleton() {
  return (
    <LoadingStatus>
      <PageBlocks />
    </LoadingStatus>
  );
}

/** The whole site: header strip and a page. Before the frame itself is ready (first visit, session check). */
export function SiteSkeleton() {
  return (
    <LoadingStatus>
      <div className="border-b border-border-soft">
        <div className="mx-auto flex w-site items-center gap-2 px-4 py-2 md:px-6">
          <Skeleton className="h-12 w-24" />
          <span className="mr-auto" />
          <Skeleton className="size-11" />
          <Skeleton className="h-11 w-20" />
          <Skeleton className="h-11 w-24" />
        </div>
      </div>
      <PageBlocks />
    </LoadingStatus>
  );
}
