import { lazy } from 'react';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

// Chunk names starting with "Customer" are what scripts/check-bundle.mjs counts as the customer's first load: the layout
// and the menu are (they open on every scan). The cart and the tracking page are lazy follow-up screens, so they are
// named differently on purpose (CartPage, OrderPage) and only download when the customer gets there.
const CustomerLayout = lazy(() => import('./CustomerLayout.jsx'));
const CustomerMenu = lazy(() => import('./CustomerMenu.jsx'));
const CartPage = lazy(() => import('./CartPage.jsx'));
const OrderPage = lazy(() => import('./OrderPage.jsx'));

// Customer routes (no login, the table token is in the URL). The layout opens the QR entry once for all of them.
// Owner: P3-13..P3-15.
export const customerRoutes = [
  {
    path: '/r/:slug/t/:token',
    element: page(
      <Area name="customer">
        <CustomerLayout />
      </Area>,
    ),
    children: [
      { index: true, element: page(<Area name="customer"><CustomerMenu /></Area>) },
      { path: 'cart', element: page(<Area name="customer"><CartPage /></Area>) },
      { path: 'order/:orderId', element: page(<Area name="customer"><OrderPage /></Area>) },
    ],
  },
];
