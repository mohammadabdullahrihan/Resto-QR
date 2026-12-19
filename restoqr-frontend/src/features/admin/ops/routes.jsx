import { lazy } from 'react';
import RequireRole from '../../auth/RequireRole.jsx';
import { page } from '../../../app/lazyPage.jsx';
import Area from '../../../components/Area.jsx';

const AdminHome = lazy(() => import('../AdminHome.jsx'));
const RefundsPage = lazy(() => import('./RefundsPage.jsx'));
const ReportsPage = lazy(() => import('./ReportsPage.jsx'));
const AuditPage = lazy(() => import('./AuditPage.jsx'));
const StaffPage = lazy(() => import('./StaffPage.jsx'));
const SettingsPage = lazy(() => import('./SettingsPage.jsx'));

const screen = (node) => page(<Area name="ops">{node}</Area>);
const ownerOnly = (node) => <RequireRole roles={['owner']}>{screen(node)}</RequireRole>;

// Dashboard, refunds, reports, audit, staff, settings (A0, A5–A9). Children of AdminLayout; paths are relative.
// Staff and settings are owner-only (the server enforces the same); manager and owner see the rest.
export const opsRoutes = [
  { index: true, element: screen(<AdminHome />) },
  { path: 'refunds', element: screen(<RefundsPage />) },
  { path: 'reports', element: screen(<ReportsPage />) },
  { path: 'audit', element: screen(<AuditPage />) },
  { path: 'staff', element: ownerOnly(<StaffPage />) },
  { path: 'settings', element: ownerOnly(<SettingsPage />) },
];
