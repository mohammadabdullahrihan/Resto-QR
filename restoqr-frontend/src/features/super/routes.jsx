import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const SuperHome = lazy(() => import('./SuperHome.jsx')); // S1
const RestaurantNewPage = lazy(() => import('./RestaurantNewPage.jsx')); // S2
const RestaurantDetailPage = lazy(() => import('./RestaurantDetailPage.jsx')); // S3
const InquiriesPage = lazy(() => import('./InquiriesPage.jsx')); // S4
const OfferPage = lazy(() => import('../offer/OfferPage.jsx')); // S5
const PaymentsPage = lazy(() => import('./PaymentsPage.jsx')); // S6
const IdlePage = lazy(() => import('./IdlePage.jsx')); // S7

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
  // The preview reuses the public site's offer words, so this page loads the marketing area too.
  { path: '/super/offer', element: guard(<OfferPage />, ['super', 'marketing']) },
  { path: '/super/payments', element: guard(<PaymentsPage />) },
  { path: '/super/idle', element: guard(<IdlePage />) },
];
