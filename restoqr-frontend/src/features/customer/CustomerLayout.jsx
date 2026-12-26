import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BrandMark } from '../../components/BrandLogo.jsx';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import { errorCode } from '../../lib/errors.js';
import { useCartStore } from '../../stores/cartStore.js';
import { useEntry } from './api.js';
import { CustomerContext } from './context.js';
import { TableIcon } from './icons.jsx';
import { clearSessionToken } from './session.js';
import { indexMenu } from './util.js';

// Error cards only exist when something went wrong: keep them (and the language toggle they carry) out of the first load.
const InvalidQr = lazy(() => import('./ErrorCards.jsx').then((m) => ({ default: m.InvalidQr })));
const Unavailable = lazy(() => import('./ErrorCards.jsx').then((m) => ({ default: m.Unavailable })));
const LoadFailed = lazy(() => import('./ErrorCards.jsx').then((m) => ({ default: m.LoadFailed })));

function Header({ restaurant, table }) {
  const { t } = useTranslation();
  const logo = restaurant.logo;
  return (
    <header className="rounded-b-3xl bg-surface px-4 pb-5 pt-4 elevate-soft">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        {logo ? (
          <img
            src={logo.url}
            alt=""
            width={logo.width ?? 64}
            height={logo.height ?? 64}
            decoding="async"
            className="size-16 shrink-0 rounded-2xl border border-border-soft bg-surface object-contain p-1 elevate-soft"
          />
        ) : (
          <BrandMark size="lg" className="rounded-2xl elevate-soft" />
        )}
        <div className="min-w-0 flex-1 basis-32 pt-1">
          <p className="break-words type-title">{restaurant.name}</p>
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 text-sm font-medium text-brand-soft-fg ring-1 ring-brand-edge">
            <TableIcon className="size-4" />
            {t('customer.table', { label: table.label })}
          </span>
        </div>
        <LanguageToggle />
      </div>
    </header>
  );
}

// A placeholder block. (Not the kit's Skeleton: its own rounded-xl would win over the shape wanted here.)
const Skeleton = ({ className }) => <div aria-hidden="true" className={`bg-skeleton animate-shimmer ${className}`} />;

function PageSkeleton() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto w-full w-customer">
      <div role="status" aria-label={t('common.loading')}>
        <Skeleton className="h-28 w-full rounded-b-3xl" />
        <div className="flex gap-2 overflow-hidden p-4">
          <Skeleton className="h-11 w-24 shrink-0 rounded-full" />
          <Skeleton className="h-11 w-20 shrink-0 rounded-full" />
          <Skeleton className="h-11 w-28 shrink-0 rounded-full" />
        </div>
        <div className="space-y-3 px-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="surface-soft flex gap-3 p-3">
              <div className="min-w-0 flex-1 space-y-2 py-1">
                <Skeleton className="h-5 w-3/4 rounded-xl" />
                <Skeleton className="h-4 w-full rounded-xl" />
                <Skeleton className="h-5 w-16 max-w-full rounded-xl" />
              </div>
              <Skeleton className="size-28 shrink-0 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

/**
 * Everything under /r/:slug/t/:token: opens the QR entry (restaurant, table, menu, table session), shows the
 * C-ERR card when the QR/session is dead, and gives the pages the entry through context.
 */
export default function CustomerLayout() {
  const { slug, token: qrToken } = useParams();
  const entry = useEntry(slug, qrToken);
  const [expiredKey, setExpiredKey] = useState(null);
  const key = `${slug}/${qrToken}`;
  const expired = expiredKey === key;
  const data = entry.data;
  const tableId = data?.table.id;

  useEffect(() => {
    if (tableId) useCartStore.getState().load(tableId);
  }, [tableId]);

  // A table token that stops working mid-visit (4 h TTL, QR regenerated, table switched off) ends the session: scan again.
  const expire = useCallback(() => {
    clearSessionToken(slug, qrToken);
    setExpiredKey(key);
  }, [slug, qrToken, key]);

  const ctx = useMemo(() => {
    if (!data) return null;
    return {
      slug,
      qrToken,
      base: `/r/${slug}/t/${qrToken}`,
      restaurant: data.restaurant,
      table: data.table,
      categories: data.menu.categories,
      byId: indexMenu(data.menu.categories),
      fromCache: data.fromCache,
      refetchEntry: entry.refetch,
      expire,
    };
  }, [data, slug, qrToken, expire, entry.refetch]);

  let body;
  if (expired) body = <InvalidQr />;
  else if (entry.isError && !data) {
    const code = errorCode(entry.error);
    if (code === 'NOT_FOUND' || code === 'TABLE_TOKEN_INVALID') body = <InvalidQr />;
    else if (code === 'ACCOUNT_SUSPENDED') body = <Unavailable />;
    else body = <LoadFailed error={entry.error} onRetry={() => entry.refetch()} />;
  } else if (!ctx) body = <PageSkeleton />;
  else {
    return (
      <CustomerContext.Provider value={ctx}>
        <div className="mx-auto flex min-h-screen-dvh w-full w-customer flex-col text-text">
          <Header restaurant={ctx.restaurant} table={ctx.table} />
          <main className="flex flex-1 flex-col">
            <Outlet />
          </main>
        </div>
      </CustomerContext.Provider>
    );
  }
  return <Suspense fallback={<PageSkeleton />}>{body}</Suspense>;
}
