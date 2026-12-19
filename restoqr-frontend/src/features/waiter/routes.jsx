import { lazy } from 'react';
import RequireRole from '../auth/RequireRole.jsx';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const WaiterLayout = lazy(() => import('./WaiterLayout.jsx'));
const Inbox = lazy(() => import('./Inbox.jsx'));
const OrderReview = lazy(() => import('./OrderReview.jsx'));
const ManualOrder = lazy(() => import('./ManualOrder.jsx'));
const TablesPage = lazy(() => import('./TablesPage.jsx'));

// Waiter routes, children of StaffLayout: W1 inbox, W2 review, W3 manual order, W4 tables & calls.
// Keep this file to lazy imports + RequireRole.
export const waiterRoutes = [
  {
    path: '/staff/waiter',
    element: <RequireRole roles={['waiter', 'manager', 'owner']}>{page(<Area name="waiter"><WaiterLayout /></Area>)}</RequireRole>,
    children: [
      { index: true, element: page(<Area name="waiter"><Inbox /></Area>) },
      { path: 'orders/:id', element: page(<Area name="waiter"><OrderReview /></Area>) },
      { path: 'new', element: page(<Area name="waiter"><ManualOrder /></Area>) },
      { path: 'tables', element: page(<Area name="waiter"><TablesPage /></Area>) },
    ],
  },
];
