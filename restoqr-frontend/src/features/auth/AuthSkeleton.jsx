import { LoadingStatus, Skeleton } from '../../components/ui/index.js';

/** The inside of a sign-in card while its data loads: two fields and a button (the real form's size, so nothing jumps). */
export function FormSkeleton({ fields = 2, announce = true }) {
  const Wrap = announce ? LoadingStatus : 'div';
  return (
    <Wrap className="space-y-4">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-12 w-full" />
        </div>
      ))}
      <Skeleton className="h-12 w-full" />
    </Wrap>
  );
}

/** A whole sign-in screen: top strip, title, intro and the form. Shown while the screen's code or strings load and while the session is checked. */
export default function AuthSkeleton() {
  return (
    <LoadingStatus className="mx-auto flex min-h-screen-dvh w-customer flex-col px-5 py-6">
      <div className="flex items-center gap-2">
        <Skeleton className="h-11 w-32" />
        <span className="mr-auto" />
        <Skeleton className="size-11" />
        <Skeleton className="h-11 w-20" />
      </div>
      <div className="mt-12 space-y-4 rounded-2xl border border-border-soft bg-surface p-5 md:p-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-12 w-full" />
        <FormSkeleton announce={false} />
      </div>
    </LoadingStatus>
  );
}
