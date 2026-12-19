import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const SuperHome = lazy(() => import('./SuperHome.jsx'));

// Super admin routes, children of StaffLayout. Keep this file to lazy imports + RequireRole.
export const superRoutes = [
  { path: '/super', element: <RequireRole roles={['superadmin']}>{page(<Area name="super"><SuperHome /></Area>)}</RequireRole> },
];
