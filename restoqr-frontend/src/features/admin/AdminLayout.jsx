import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart3, LayoutDashboard, QrCode, ScrollText, Settings, UtensilsCrossed, Undo2, Users } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.js';
import { cx } from '../../components/ui/index.js';

// Admin sub-navigation (02 §1): owner-only entries are hidden from managers; the server enforces it anyway.
const LINKS = [
  { to: '/admin', end: true, key: 'dashboard', icon: LayoutDashboard },
  { to: '/admin/menu', key: 'menu', icon: UtensilsCrossed },
  { to: '/admin/tables', key: 'tables', icon: QrCode },
  { to: '/admin/refunds', key: 'refunds', icon: Undo2 },
  { to: '/admin/reports', key: 'reports', icon: BarChart3 },
  { to: '/admin/audit', key: 'audit', icon: ScrollText },
  { to: '/admin/staff', key: 'staff', icon: Users, ownerOnly: true },
  { to: '/admin/settings', key: 'settings', icon: Settings, ownerOnly: true },
];

/**
 * Phones: a row of icon pills that scrolls sideways inside its own box (the page never overflows) and keeps the active page
 * in view. md+: a sticky sidebar card with the active entry marked by a bar on its left edge.
 */
export default function AdminLayout() {
  const { t } = useTranslation();
  const role = useAuthStore((s) => s.user?.role);
  const { pathname } = useLocation();
  const list = useRef(null);

  // Bring the current page's pill into view on phones (jsdom has no scrollIntoView; the optional call keeps tests quiet).
  useEffect(() => {
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [pathname]);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row md:gap-6">
      <nav aria-label={t('adminNav.label')} className="md:w-sidebar md:shrink-0">
        <ul ref={list} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 no-scrollbar md:sticky md:top-sidebar md:mx-0 md:flex-col md:gap-1 md:overflow-visible md:surface-card md:p-2">
          {LINKS.filter((l) => !l.ownerOnly || role === 'owner').map(({ to, end, key, icon: Icon }) => (
            <li key={to} className="shrink-0">
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  cx(
                    'relative flex min-h-12 items-center gap-3 whitespace-nowrap rounded-full px-4 text-base font-medium transition-ui md:rounded-xl md:px-3',
                    isActive
                      ? 'bg-gradient-brand text-primary-text shadow-glow md:bg-none md:bg-brand-soft md:text-brand-soft-fg md:shadow-none md:before:absolute md:before:inset-y-2 md:before:left-0 md:before:w-1 md:before:rounded-full md:before:bg-primary'
                      : 'border border-border-soft bg-surface text-text-2 shadow-sm hover:bg-surface-2 hover:text-text md:border-transparent md:bg-transparent md:shadow-none',
                  )
                }
              >
                <Icon aria-hidden="true" className="size-5 shrink-0" />
                {t(`adminNav.${key}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}
