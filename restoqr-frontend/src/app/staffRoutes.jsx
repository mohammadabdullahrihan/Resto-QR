import { lazy } from 'react';
import { page } from './lazyPage.jsx';
import { adminRoutes } from '../features/admin/routes.jsx';
import { waiterRoutes } from '../features/waiter/routes.jsx';
import { kitchenRoutes } from '../features/kitchen/routes.jsx';
import { cashierRoutes } from '../features/cashier/routes.jsx';
import { superRoutes } from '../features/super/routes.jsx';

const StaffLayout = lazy(() => import('../components/StaffLayout.jsx'));

/** Everything behind a staff login, in one chunk fetched by app/routes.jsx on the first /staff, /admin or /super visit. */
export const staffRoutes = [
  {
    element: page(<StaffLayout />),
    children: [...adminRoutes, ...waiterRoutes, ...kitchenRoutes, ...cashierRoutes, ...superRoutes],
  },
];
