import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const SuperHome = lazy(() => import('./SuperHome.jsx')); // S1
const RestaurantNewPage = lazy(() => import('./RestaurantNewPage.jsx')); // S2
const RestaurantDetailPage = lazy(() => import('./RestaurantDetailPage.jsx')); // S3
const InquiriesPage = lazy(() => import('./InquiriesPage.jsx')); // S4

const guard = (el, areas = 'super') => <RequireRole roles={['superadmin']}>{page(<Area name={areas}>{el}</Area>)}</RequireRole>;
// The look-inside view reuses the owner's screens' wording (reports, refunds, audit, staff), so it loads those areas too.
const inside = ['super', 'ops', 'catalog'];

// Super admin routes, children of StaffLayout. Keep this file to lazy imports + RequireRole.
export const superRoutes = [
  { path: '/super', element: guard(<SuperHome />) },
  { path: '/super/restaurants/new', element: guard(<RestaurantNewPage />) },
  { path: '/super/restaurants/:id', element: guard(<RestaurantDetailPage />, inside) },
  { path: '/super/restaurants/:id/:tab', element: guard(<RestaurantDetailPage />, inside) },
  { path: '/super/inquiries', element: guard(<InquiriesPage />) },
];
