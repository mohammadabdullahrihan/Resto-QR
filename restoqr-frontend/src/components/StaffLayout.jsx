import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogOut } from 'lucide-react';
import { useAuthStore } from '../stores/authStore.js';
import { logout, unsentWork } from '../lib/auth.js';
import { appsFor } from '../lib/nav.js';
import { useStaffSocket } from '../lib/staffSocket.js';
import { useSyncTriggers } from '../lib/syncQueue.js';
import { useEffect, useRef, useState } from 'react';
import { Button, ConfirmDialog, cx, ThemeToggle } from './ui/index.js';
import LanguageToggle from './LanguageToggle.jsx';
import OfflineBadge from './OfflineBadge.jsx';
import InstallAppButton from '../features/auth/InstallAppButton.jsx';
import SocketStrip from './SocketStrip.jsx';

export default function StaffLayout() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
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
    <div data-density="staff" className="min-h-screen-dvh bg-bg text-text">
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
      <header className="sticky top-0 z-header border-b border-border bg-surface">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
          <span className="text-xl font-bold text-primary">{t('app.name')}</span>
          {apps.length > 1 && (
            <nav aria-label={t('nav.apps')} className="flex flex-wrap gap-1">
              {apps.map((a) => (
                <NavLink
                  key={a.to}
                  to={a.to}
                  className={({ isActive }) =>
                    cx('inline-flex min-h-11 staff:min-h-12 items-center rounded-md px-3 text-base font-medium', isActive ? 'bg-surface-2 text-text' : 'text-text-2 hover:bg-surface-2')
                  }
                >
                  {t(a.labelKey)}
                </NavLink>
              ))}
            </nav>
          )}
          <OfflineBadge />
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {user && (
              <span className="hidden text-sm text-text-2 sm:inline">
                {user.name} · {t(`roles.${user.role}`)}
              </span>
            )}
            <InstallAppButton />
            <ThemeToggle />
            <LanguageToggle />
            <Button variant="ghost" onClick={onLogoutClick}>
              <LogOut aria-hidden="true" className="size-5" />
              {t('common.logout')}
            </Button>
          </div>
        </div>
        <SocketStrip />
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
      <main id="main" ref={main} tabIndex={-1} className="p-4 focus:outline-none md:p-6">
        <Outlet />
      </main>
    </div>
  );
}
