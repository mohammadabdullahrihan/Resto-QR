import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const WaiterHome = lazy(() => import('./WaiterHome.jsx'));

// Waiter routes, children of StaffLayout. Keep this file to lazy imports + RequireRole.
export const waiterRoutes = [
  { path: '/staff/waiter', element: <RequireRole roles={['waiter', 'manager', 'owner']}>{page(<Area name="waiter"><WaiterHome /></Area>)}</RequireRole> },
];
