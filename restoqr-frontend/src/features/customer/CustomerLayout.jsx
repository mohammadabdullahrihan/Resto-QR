import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import { Skeleton, SkeletonList } from '../../components/ui/index.js';
import { errorCode } from '../../lib/errors.js';
import { useCartStore } from '../../stores/cartStore.js';
import { useEntry } from './api.js';
import { CustomerContext } from './context.js';
import { clearSessionToken } from './session.js';
import { indexMenu } from './util.js';

// Error cards only exist when something went wrong: keep them (and the language toggle they carry) out of the first load.
const InvalidQr = lazy(() => import('./ErrorCards.jsx').then((m) => ({ default: m.InvalidQr })));
const Unavailable = lazy(() => import('./ErrorCards.jsx').then((m) => ({ default: m.Unavailable })));
const LoadFailed = lazy(() => import('./ErrorCards.jsx').then((m) => ({ default: m.LoadFailed })));

function Header({ restaurant, table }) {
  const { t } = useTranslation();
  const ref = useRef(null);

  // The header wraps (long restaurant name, 200% zoom, large text), so its height is not a constant. The sticky chip row
  // and the scroll offsets read it from --customer-header-h on the page wrapper (index.css: top-customer-header).
  useLayoutEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!el || !host) return undefined;
    const publish = () => host.style.setProperty('--customer-header-h', `${el.offsetHeight}px`);
    publish();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      host.style.removeProperty('--customer-header-h');
    };
  }, []);

  return (
    <header ref={ref} className="sticky top-0 z-header flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border bg-surface px-4 py-1">
      {restaurant.logo && (
        <img
          src={restaurant.logo.url}
          alt=""
          width={restaurant.logo.width ?? 32}
          height={restaurant.logo.height ?? 32}
          decoding="async"
          className="size-8 shrink-0 rounded-md object-contain"
        />
      )}
      <p className="min-w-0 grow break-words text-lg font-medium">{restaurant.name}</p>
      <span className="shrink-0 rounded-full bg-surface-2 px-3 py-1 text-sm font-medium text-text">{t('customer.table', { label: table.label })}</span>
      <LanguageToggle />
    </header>
  );
}

function PageSkeleton() {
  const { t } = useTranslation();
  return (
    <main className="p-4">
      <div role="status" aria-label={t('common.loading')}>
        <Skeleton className="h-12 w-full rounded-none" />
        <div className="space-y-3 p-4">
          <Skeleton className="h-11 w-full" />
          <SkeletonList rows={5} rowClassName="h-24" />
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
        <div className="mx-auto flex min-h-screen-dvh w-full w-customer flex-col bg-bg text-text">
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
