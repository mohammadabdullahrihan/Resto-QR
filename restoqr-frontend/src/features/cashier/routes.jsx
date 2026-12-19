import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const CashierHome = lazy(() => import('./CashierHome.jsx'));

// Cashier routes, children of StaffLayout. Keep this file to lazy imports + RequireRole.
export const cashierRoutes = [
  { path: '/staff/cashier', element: <RequireRole roles={['cashier', 'manager', 'owner']}>{page(<Area name="cashier"><CashierHome /></Area>)}</RequireRole> },
];
