import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import { catalogRoutes } from './catalog/routes.jsx';
import { opsRoutes } from './ops/routes.jsx';

const AdminLayout = lazy(() => import('./AdminLayout.jsx'));

// /admin/* : one shell (AdminLayout) around the catalog and ops pages. Do not edit; add routes in catalog/ or ops/.
export const adminRoutes = [
  {
    path: '/admin',
    element: <RequireRole roles={['manager', 'owner']}>{page(<AdminLayout />)}</RequireRole>,
    children: [...opsRoutes, ...catalogRoutes],
  },
];
