import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const SuperHome = lazy(() => import('./SuperHome.jsx')); // S1
const RestaurantNewPage = lazy(() => import('./RestaurantNewPage.jsx')); // S2
const RestaurantDetailPage = lazy(() => import('./RestaurantDetailPage.jsx')); // S3
const InquiriesPage = lazy(() => import('./InquiriesPage.jsx')); // S4

const guard = (el) => <RequireRole roles={['superadmin']}>{page(<Area name="super">{el}</Area>)}</RequireRole>;

// Super admin routes, children of StaffLayout. Keep this file to lazy imports + RequireRole.
export const superRoutes = [
  { path: '/super', element: guard(<SuperHome />) },
  { path: '/super/restaurants/new', element: guard(<RestaurantNewPage />) },
  { path: '/super/restaurants/:id', element: guard(<RestaurantDetailPage />) },
  { path: '/super/inquiries', element: guard(<InquiriesPage />) },
];
