import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogOut } from 'lucide-react';
import { useAuthStore } from '../stores/authStore.js';
import { logout } from '../lib/auth.js';
import { appsFor } from '../lib/nav.js';
import { useStaffSocket } from '../lib/staffSocket.js';
import { useSyncTriggers } from '../lib/syncQueue.js';
import { useEffect } from 'react';
import { Button, cx, ThemeToggle } from './ui/index.js';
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
  }, []);

  const apps = user ? appsFor(user.role) : [];

  return (
    <div className="min-h-screen-dvh bg-bg text-text">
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
                    cx('inline-flex min-h-11 items-center rounded-md px-3 text-base font-medium', isActive ? 'bg-surface-2 text-text' : 'text-text-2 hover:bg-surface-2')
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
            <Button
              variant="ghost"
              onClick={async () => {
                await logout();
                navigate('/login', { replace: true });
              }}
            >
              <LogOut aria-hidden="true" className="size-5" />
              {t('common.logout')}
            </Button>
          </div>
        </div>
        <SocketStrip />
      </header>
      <main className="p-4 md:p-6">
        <Outlet />
      </main>
    </div>
  );
}
