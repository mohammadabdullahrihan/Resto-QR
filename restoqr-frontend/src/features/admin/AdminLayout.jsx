import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart3, LayoutDashboard, QrCode, ScrollText, Settings, UtensilsCrossed, Undo2, Users } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.js';
import { useRestaurantBrand } from '../../lib/restaurantBrand.js';
import { cx } from '../../components/ui/index.js';
import { m, PageTransition, SPRING } from '../../components/motion/index.js';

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
 * Phones: a row of pills that scrolls sideways inside its own box (the page never overflows) and keeps the active page in
 * view. md+: a labelled sidebar on the page ground (no card), the restaurant's name as its scope, and the active entry
 * marked by one white pill with a soft shadow that slides between the entries (Framer Motion shared layout id).
 */
export default function AdminLayout() {
  const { t } = useTranslation();
  const role = useAuthStore((s) => s.user?.role);
  const brand = useRestaurantBrand();
  const { pathname } = useLocation();
  const list = useRef(null);

  // Bring the current page's pill into view on phones (jsdom has no scrollIntoView; the optional call keeps tests quiet).
  useEffect(() => {
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [pathname]);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row md:gap-10">
      <nav aria-label={t('adminNav.label')} className="md:w-sidebar md:shrink-0">
        <div className="md:sticky md:top-sidebar">
          {brand.name && (
            <div className="mb-3 hidden px-3 md:block">
              <p className="truncate type-label text-text">{brand.name}</p>
              {role && <p className="text-caption text-text-2">{t(`roles.${role}`)}</p>}
            </div>
          )}
          <ul ref={list} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 no-scrollbar md:mx-0 md:flex-col md:gap-0.5 md:overflow-visible md:p-0">
            {LINKS.filter((l) => !l.ownerOnly || role === 'owner').map(({ to, end, key, icon: Icon }) => (
              <li key={to} className="shrink-0">
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cx(
                      'relative isolate flex min-h-12 items-center gap-3 whitespace-nowrap rounded-full border px-4 text-base transition-ui md:min-h-11 md:staff:min-h-12 md:rounded-xl md:border-transparent md:px-3',
                      isActive ? 'border-transparent font-medium text-text' : 'border-border-soft text-text-2 hover:bg-surface-2 hover:text-text md:border-transparent',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {/* One pill that slides from the old entry to the new one (shared layout id), instead of each entry painting its own. */}
                      {isActive && <m.span layoutId="admin-nav-pill" transition={SPRING} className="absolute inset-0 -z-10 rounded-full border-2 border-surface bg-surface elevate-soft md:rounded-xl" />}
                      <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
                      {t(`adminNav.${key}`)}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        <PageTransition>
          <Outlet />
        </PageTransition>
      </div>
    </div>
  );
}
