import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useMatch, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BrandMark } from '../../components/BrandLogo.jsx';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import { Skeleton } from '../../components/ui/index.js';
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
  // The restaurant's name is the page's h1 on the menu; the cart and the order page bring their own h1.
  const Name = useMatch('/r/:slug/t/:token') ? 'h1' : 'p';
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
          <Name className="break-words type-title">{restaurant.name}</Name>
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 text-sm font-medium text-brand-soft-fg ring-1 ring-brand-edge">
            <TableIcon className="size-4" />
            {table.kind === 'takeaway' ? t('customer.takeawayChip') : t('customer.table', { label: table.label })}
          </span>
        </div>
        <LanguageToggle />
      </div>
    </header>
  );
}

function SkipLink() {
  const { t } = useTranslation();
  return (
    <a
      href="#main"
      onClick={(e) => {
        e.preventDefault();
        document.getElementById('main')?.focus();
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-toast focus:rounded-md focus:bg-surface focus:px-4 focus:py-3 focus:text-base focus:font-medium focus:text-text focus:elevate-md"
    >
      {t('common.skipToContent')}
    </a>
  );
}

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
        <div className="space-y-6 px-4 pb-8">
          <Skeleton className="h-7 w-40" />
          <div className="grid grid-cols-2 gap-x-3 gap-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="surface-soft relative mt-10 flex h-44 flex-col items-center gap-2 px-3 pt-16">
                <Skeleton className="absolute -top-10 left-1/2 size-24 -translate-x-1/2 rounded-full" />
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="mt-auto h-6 w-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}

const reload = () => window.location.reload();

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
  const { pathname } = useLocation();
  const lastPath = useRef(pathname);

  // Moving between the menu, the cart and an order is a page change for a screen-reader user: start again at the top of the new page.
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [pathname]);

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
  if (expired) body = <InvalidQr onRetry={reload} />;
  else if (entry.isError && !data) {
    const code = errorCode(entry.error);
    if (code === 'NOT_FOUND') body = <InvalidQr />; // a wrong, rotated or switched-off QR cannot heal itself: no retry button (02 C-ERR)
    else if (code === 'TABLE_TOKEN_INVALID') body = <InvalidQr onRetry={reload} />;
    else if (code === 'ACCOUNT_SUSPENDED') body = <Unavailable onRetry={reload} />;
    else body = <LoadFailed error={entry.error} onRetry={() => entry.refetch()} />;
  } else if (!ctx) body = <PageSkeleton />;
  else {
    return (
      <CustomerContext.Provider value={ctx}>
        <div className="mx-auto flex min-h-screen-dvh w-full w-customer flex-col text-text">
          <SkipLink />
          <Header restaurant={ctx.restaurant} table={ctx.table} />
          <main id="main" tabIndex={-1} className="flex flex-1 flex-col focus:outline-none">
            <Outlet />
          </main>
        </div>
      </CustomerContext.Provider>
    );
  }
  return <Suspense fallback={<PageSkeleton />}>{body}</Suspense>;
}
