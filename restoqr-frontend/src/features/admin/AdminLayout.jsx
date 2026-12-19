import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore.js';
import { cx } from '../../components/ui/index.js';

// Admin sub-navigation (02 §1): owner-only entries are hidden from managers; the server enforces it anyway.
const LINKS = [
  { to: '/admin', end: true, key: 'dashboard' },
  { to: '/admin/menu', key: 'menu' },
  { to: '/admin/tables', key: 'tables' },
  { to: '/admin/refunds', key: 'refunds' },
  { to: '/admin/reports', key: 'reports' },
  { to: '/admin/audit', key: 'audit' },
  { to: '/admin/staff', key: 'staff', ownerOnly: true },
  { to: '/admin/settings', key: 'settings', ownerOnly: true },
];

export default function AdminLayout() {
  const { t } = useTranslation();
  const role = useAuthStore((s) => s.user?.role);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row">
      <nav aria-label={t('adminNav.label')} className="md:w-52 md:shrink-0">
        <ul className="-m-1 flex gap-2 overflow-x-auto p-1 md:flex-col md:overflow-visible">
          {LINKS.filter((l) => !l.ownerOnly || role === 'owner').map((l) => (
            <li key={l.to}>
              <NavLink
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  cx('flex min-h-12 items-center whitespace-nowrap rounded-md px-3 text-base font-medium', isActive ? 'bg-surface text-primary elevate-sm' : 'text-text-2 hover:bg-surface-2')
                }
              >
                {t(`adminNav.${l.key}`)}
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
