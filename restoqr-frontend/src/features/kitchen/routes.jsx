import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const KitchenHome = lazy(() => import('./KitchenHome.jsx'));

// Kitchen routes, children of StaffLayout. Keep this file to lazy imports + RequireRole.
export const kitchenRoutes = [
  { path: '/staff/kitchen', element: <RequireRole roles={['kitchen', 'manager', 'owner']}>{page(<Area name="kitchen"><KitchenHome /></Area>)}</RequireRole> },
];
