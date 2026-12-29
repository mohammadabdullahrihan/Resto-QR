import { lazy } from 'react';
import RequireRole from '../../auth/RequireRole.jsx';
import { page } from '../../../app/lazyPage.jsx';
import Area from '../../../components/Area.jsx';
import { guideRoutes } from '../guide/routes.jsx';

const AdminHome = lazy(() => import('../AdminHome.jsx'));
const RefundsPage = lazy(() => import('./RefundsPage.jsx'));
const ReportsPage = lazy(() => import('./ReportsPage.jsx'));
const AuditPage = lazy(() => import('./AuditPage.jsx'));
const StaffPage = lazy(() => import('./StaffPage.jsx'));
const SettingsPage = lazy(() => import('./SettingsPage.jsx'));
const SubscriptionPage = lazy(() => import('./SubscriptionPage.jsx'));
const OutletsPage = lazy(() => import('./OutletsPage.jsx'));
const FeedbackPage = lazy(() => import('./FeedbackPage.jsx'));

const screen = (node) => page(<Area name="ops">{node}</Area>);
const ownerOnly = (node) => <RequireRole roles={['owner']}>{screen(node)}</RequireRole>;

// Dashboard, refunds, reports, audit, staff, settings, subscription, outlets, guide (A0, A5–A12). Children of AdminLayout; paths are relative.
// Staff, settings, subscription and outlets are owner-only (the server enforces the same); manager and owner see the rest.
export const opsRoutes = [
  { index: true, element: screen(<AdminHome />) },
  { path: 'refunds', element: screen(<RefundsPage />) },
  { path: 'reports', element: screen(<ReportsPage />) },
  { path: 'audit', element: screen(<AuditPage />) },
  { path: 'feedback', element: screen(<FeedbackPage />) }, // A13 (D94): guests' ratings, owner and manager
  { path: 'staff', element: ownerOnly(<StaffPage />) },
  { path: 'settings', element: ownerOnly(<SettingsPage />) },
  { path: 'subscription', element: ownerOnly(<SubscriptionPage />) }, // A10 (D67)
  { path: 'outlets', element: ownerOnly(<OutletsPage />) }, // A11 (D71)
  ...guideRoutes, // A12 (D77): the Restaurant guide, owner and manager
];
