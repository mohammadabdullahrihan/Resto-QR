import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Banknote, ChefHat, ConciergeBell, LayoutDashboard, LogOut, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../stores/authStore.js';
import { useRestaurantBrand } from '../lib/restaurantBrand.js';
import { BrandLogo } from './BrandLogo.jsx';
import { logout, unsentWork } from '../lib/auth.js';
import { appsFor } from '../lib/nav.js';
import { useStaffSocket } from '../lib/staffSocket.js';
import { useSyncTriggers } from '../lib/syncQueue.js';
import { useEffect, useRef, useState } from 'react';
import { Avatar, Button, ConfirmDialog, cx, ThemeToggle } from './ui/index.js';
import LanguageToggle from './LanguageToggle.jsx';
import OfflineBadge from './OfflineBadge.jsx';
import InstallAppButton from '../features/auth/InstallAppButton.jsx';
import SocketStrip from './SocketStrip.jsx';
import { m, MotionRoot, PageTransition, screenKey, SPRING } from './motion/index.js';

// The admin area has its own sidebar layout that animates its own content, so this shell must not replay the whole admin screen (sidebar included).
const shellKey = (pathname) => (pathname.startsWith('/admin') ? '/admin' : screenKey(pathname));

// One icon per app (keyed by route) so the top bar reads at a glance; icons live here, not in lib/nav.js (that file is in the entry bundle).
const APP_ICONS = { '/admin': LayoutDashboard, '/staff/waiter': ConciergeBell, '/staff/kitchen': ChefHat, '/staff/cashier': Banknote, '/super': ShieldCheck };

function StaffShell() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const brand = useRestaurantBrand();
  const navigate = useNavigate();
  useStaffSocket(); // live updates + backfill for every staff screen
  useSyncTriggers(); // outbox flush on online / foreground / timer (Dexie stays out of the customer bundle)
  // Queued waiter orders/status changes must send even if the app reloads on another staff screen.
  useEffect(() => {
    import('../lib/waiterSenders.js').then((m) => m.registerWaiterSenders());
    import('../features/kitchen/api.js'); // registers the kitchen outbox sender (module side effect)
  }, []);

  // Staff density: 48 px touch targets (`staff:` variant in index.css). Portalled sheets/dialogs live under <body>,
  // so it is mirrored there while this layout is mounted.
  useEffect(() => {
    document.body.dataset.density = 'staff';
    return () => {
      delete document.body.dataset.density;
    };
  }, []);

  // A route change moves focus to <main> (otherwise keyboard and screen-reader users stay on a link that no longer exists).
  const main = useRef(null);
  const { pathname } = useLocation();
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (pathname !== firstPath.current) main.current?.focus({ preventScroll: true });
  }, [pathname]);

  const [unsent, setUnsent] = useState(0); // >0 asks before signing out: those rows exist only on this device
  const signOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };
  const onLogoutClick = async () => {
    const n = await unsentWork();
    if (n > 0) setUnsent(n);
    else await signOut();
  };

  const apps = user ? appsFor(user.role) : [];

  return (
    <div data-density="staff" className="min-h-screen-dvh text-text">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-toast focus:rounded-md focus:bg-surface focus:px-4 focus:py-3 focus:text-base focus:font-medium focus:text-text focus:elevate-md"
      >
        {t('common.skipToContent')}
      </a>
      <header className="sticky top-0 z-header border-b border-border-soft bg-surface">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
          {/* Inside a restaurant the restaurant's own logo and name; RestoQR's logo only until the restaurant sets its own (or for the super admin). */}
          <span className="order-1 flex items-center gap-2">
            {brand.logo ? (
              <>
                <img
                  src={brand.logo.url}
                  alt=""
                  width={brand.logo.width ?? 40}
                  height={brand.logo.height ?? 40}
                  decoding="async"
                  className="size-10 shrink-0 rounded-xl border border-border-soft bg-surface object-contain p-0.5"
                />
                <span className="type-heading sr-only text-text sm:not-sr-only">{brand.name}</span>
              </>
            ) : (
              <BrandLogo size="md" />
            )}
          </span>
          {apps.length > 1 && (
            <nav aria-label={t('nav.apps')} className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto px-1 pb-2 no-scrollbar md:order-2 md:mx-0 md:w-auto md:overflow-visible md:px-0 md:pb-0">
              {apps.map((a) => {
                const Icon = APP_ICONS[a.to];
                return (
                  <NavLink
                    key={a.to}
                    to={a.to}
                    className={({ isActive }) =>
                      cx(
                        'relative isolate inline-flex min-h-11 staff:min-h-12 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-base font-medium transition-ui',
                        isActive ? 'font-bold text-text' : 'text-text-2 hover:bg-surface-2 hover:text-text',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {/* The active app's pill slides to the next one (shared layout id). */}
                        {isActive && <m.span layoutId="staff-app-pill" transition={SPRING} className="absolute inset-0 -z-10 rounded-xl bg-surface-2 elevate-soft" />}
                        {Icon && <Icon aria-hidden="true" className="size-5" />}
                        {/* Phones: only the current app keeps its word (the other three stay icons + screen-reader names). */}
                        <span className={isActive ? undefined : 'sr-only md:not-sr-only'}>{t(a.labelKey)}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          )}
          <div className="order-1 md:order-2">
            <OfflineBadge />
          </div>
          <div className="order-2 ml-auto flex items-center gap-1 md:order-3">
            {user && (
              <span className="mr-1 hidden items-center gap-2 rounded-full bg-surface-2 py-1 pl-1 pr-4 md:inline-flex">
                <Avatar name={user.name} size="sm" />
                <span className="flex flex-col leading-tight">
                  <span className="type-label text-text">{user.name}</span>
                  <span className="text-caption text-text-2">{t(`roles.${user.role}`)}</span>
                </span>
              </span>
            )}
            {user && <Avatar name={user.name} size="sm" label={`${user.name}, ${t(`roles.${user.role}`)}`} className="md:hidden" />}
            <InstallAppButton />
            <ThemeToggle />
            <LanguageToggle />
            <Button variant="ghost" className="px-3" onClick={onLogoutClick}>
              <LogOut aria-hidden="true" className="size-5" />
              <span className="sr-only md:not-sr-only">{t('common.logout')}</span>
            </Button>
          </div>
        </div>
        {/* The super admin has no restaurant and so no live connection to lose: no "connection down" strip for that role. */}
        {user?.role !== 'superadmin' && <SocketStrip />}
        <ConfirmDialog
          open={unsent > 0}
          tone="danger"
          title={t('common.logoutUnsentTitle')}
          body={t('common.logoutUnsentBody', { count: unsent })}
          confirmLabel={t('common.logoutAnyway')}
          onConfirm={signOut}
          onCancel={() => setUnsent(0)}
        />
      </header>
      <main id="main" ref={main} tabIndex={-1} className="p-4 focus:outline-none md:p-6 lg:p-8">
        <PageTransition routeKey={shellKey}>
          <Outlet />
        </PageTransition>
      </main>
    </div>
  );
}

/** The staff, admin and super screens all live inside this shell, so the motion provider is mounted here once. */
export default function StaffLayout() {
  return (
    <MotionRoot>
      <StaffShell />
    </MotionRoot>
  );
}
