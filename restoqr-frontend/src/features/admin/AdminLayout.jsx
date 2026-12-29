import { lazy, Suspense, useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Area from '../../components/Area.jsx';
import { useAuthStore } from '../../stores/authStore.js';
import { useRestaurantBrand } from '../../lib/restaurantBrand.js';
import { cx, Icon3D } from '../../components/ui/index.js';
import { m, PageTransition, SPRING } from '../../components/motion/index.js';
import OutletSwitcher from './OutletSwitcher.jsx';
import { useOutlets } from './ops/api.js';
import { useGuideProgress } from './guide/useGuideProgress.js';

// The slim "next step" bar of the first-run guide (docs/02 A12): its own chunk and its own strings (area `guide`), fetched only for an owner who still has a step to do.
const NextStepBar = lazy(() => import('./guide/NextStepBar.jsx'));

// Admin sub-navigation (02 §1): owner-only entries are hidden from managers; the server enforces it anyway.
const LINKS = [
  { to: '/admin', end: true, key: 'dashboard', icon: 'dashboard' },
  { to: '/admin/menu', key: 'menu', icon: 'menu' },
  { to: '/admin/tables', key: 'tables', icon: 'qr' },
  { to: '/admin/refunds', key: 'refunds', icon: 'refund' },
  { to: '/admin/reports', key: 'reports', icon: 'report' },
  { to: '/admin/feedback', key: 'feedback', icon: 'inquiries' }, // A13 (D94)
  { to: '/admin/audit', key: 'audit', icon: 'audit' },
  { to: '/admin/staff', key: 'staff', icon: 'staff', ownerOnly: true },
  { to: '/admin/settings', key: 'settings', icon: 'settings', ownerOnly: true },
  { to: '/admin/outlets', key: 'outlets', icon: 'plate', ownerOnly: true }, // D71: the group's home; the switcher below shows only with two or more
  { to: '/admin/subscription', key: 'subscription', icon: 'card', ownerOnly: true },
  { to: '/admin/guide', key: 'guide', icon: 'rocket' }, // A12 (D77): the manual; owner and manager
];

/**
 * Phones: a row of pills that scrolls sideways inside its own box (the page never overflows) and keeps the active page in
 * view. md+: a labelled sidebar on the page ground (no card), the restaurant's name as its scope, and the active entry
 * marked by one white pill with a soft shadow that slides between the entries (Framer Motion shared layout id).
 * An owner whose account is a group of outlets (D71, two or more) gets the outlet menu in place of the plain restaurant name,
 * on phones above the pills too.
 */
export default function AdminLayout() {
  const { t } = useTranslation();
  const role = useAuthStore((s) => s.user?.role);
  const brand = useRestaurantBrand();
  const { pathname } = useLocation();
  const list = useRef(null);
  const outlets = useOutlets(role === 'owner').data?.outlets ?? [];
  // First-run guide (owner only, inert for everyone else): while a step is left the sidebar entry of the next step gets a soft ring, and every page but the dashboard (which has the card) the bar.
  const guide = useGuideProgress();
  const attention = guide.showBar ? guide.next?.nav ?? null : null;
  const onDashboard = pathname.replace(/\/$/, '') === '/admin';
  // The guide is a reading page with its own contents list: the admin menu would make a second sidebar beside it, so it steps aside there (the guide has a back link).
  const reading = pathname.replace(/\/$/, '') === '/admin/guide';

  // Bring the current page's pill into view on phones (jsdom has no scrollIntoView; the optional call keeps tests quiet).
  useEffect(() => {
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [pathname]);

  return (
    <div data-admin-shell className={cx('mx-auto flex flex-col gap-4 md:flex-row md:gap-10', reading ? 'max-w-6xl' : 'max-w-7xl')}>
      {!reading && <nav aria-label={t('adminNav.label')} className="md:w-sidebar md:shrink-0">
        <div className="md:sticky md:top-sidebar">
          {outlets.length >= 2 && (
            <div className="mb-2 md:mb-4">
              <OutletSwitcher outlets={outlets} />
              {role && <p className="mt-1 hidden px-3 text-caption text-text-2 md:block">{t(`roles.${role}`)}</p>}
            </div>
          )}
          {outlets.length < 2 && brand.name && (
            <div className="mb-3 hidden px-3 md:block">
              <p className="truncate type-label text-text">{brand.name}</p>
              {role && <p className="text-caption text-text-2">{t(`roles.${role}`)}</p>}
            </div>
          )}
          <ul ref={list} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 no-scrollbar md:mx-0 md:flex-col md:gap-0.5 md:overflow-visible md:p-0">
            {LINKS.filter((l) => !l.ownerOnly || role === 'owner').map(({ to, end, key, icon }) => (
              <li key={to} className="shrink-0">
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cx(
                      'relative isolate flex min-h-12 items-center gap-3 whitespace-nowrap rounded-full border px-4 text-base transition-ui md:min-h-11 md:staff:min-h-12 md:rounded-xl md:border-transparent md:px-3',
                      isActive ? 'border-transparent font-medium text-text' : 'border-border-soft text-text-2 hover:bg-surface-2 hover:text-text md:border-transparent',
                      !isActive && attention === to && 'guide-nudge',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {/* One pill that slides from the old entry to the new one (shared layout id), instead of each entry painting its own. */}
                      {isActive && <m.span layoutId="admin-nav-pill" transition={SPRING} className="absolute inset-0 -z-10 rounded-full border-2 border-surface bg-surface elevate-soft md:rounded-xl" />}
                      <Icon3D name={icon} size="md" />
                      {t(`adminNav.${key}`)}
                      {attention === to && <span className="sr-only"> ({t('adminNav.nextStepHint')})</span>}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </nav>}
      <div className="min-w-0 flex-1">
        {guide.showBar && !onDashboard && (
          <Suspense fallback={null}>
            <Area name="guide">
              <NextStepBar step={guide.next} doneCount={guide.doneCount} total={guide.total} onDismiss={guide.dismiss} />
            </Area>
          </Suspense>
        )}
        <PageTransition>
          <Outlet />
        </PageTransition>
      </div>
    </div>
  );
}
