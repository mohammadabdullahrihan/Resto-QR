import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const CashierHome = lazy(() => import('./CashierHome.jsx'));
const SessionPage = lazy(() => import('./SessionPage.jsx'));

const roles = ['cashier', 'manager', 'owner'];

// Cashier routes, children of StaffLayout. Keep this file to lazy imports + RequireRole.
export const cashierRoutes = [
  { path: '/staff/cashier', element: <RequireRole roles={roles}>{page(<Area name="cashier"><CashierHome /></Area>)}</RequireRole> },
  { path: '/staff/cashier/sessions/:id', element: <RequireRole roles={roles}>{page(<Area name="cashier"><SessionPage /></Area>)}</RequireRole> },
];
