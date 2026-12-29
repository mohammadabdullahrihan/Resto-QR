import { lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';
import { Button, Card } from '../../components/ui/index.js';

// Chunk names starting with "Customer" are what scripts/check-bundle.mjs counts as the customer's first load: the layout
// and the menu are (they open on every scan). The cart and the tracking page are lazy follow-up screens, so they are
// named differently on purpose (CartPage, OrderPage) and only download when the customer gets there.
const CustomerLayout = lazy(() => import('./CustomerLayout.jsx'));
const CustomerMenu = lazy(() => import('./CustomerMenu.jsx'));
const CartPage = lazy(() => import('./CartPage.jsx'));
const OrderPage = lazy(() => import('./OrderPage.jsx'));
const ScanPage = lazy(() => import('./ScanPage.jsx'));

// The cart and tracking strings live in their own area file (customerOrder.json): they are only needed on those two
// screens, so the menu's first load does not carry them (check-bundle counts customer.json, not this one).
const CHECKOUT_AREAS = ['customer', 'customerOrder'];

// A screen that cannot even load (a chunk that was not fetched while the signal was gone, a deploy in between) shows this card with a way
// to try again, instead of the router's developer error page.
function LoadCrash() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex min-h-screen-dvh w-customer flex-col justify-center p-4">
      <Card role="alert" className="space-y-3 text-center">
        <h1 className="text-2xl font-bold">{t('app.crashTitle')}</h1>
        <p className="text-text-2">{t('app.crashBody')}</p>
        <Button onClick={() => window.location.reload()}>{t('app.reload')}</Button>
      </Card>
    </main>
  );
}

// Customer routes (no login, the table token is in the URL). The layout opens the QR entry once for all of them.
// Owner: P3-13..P3-15.
export const customerRoutes = [
  // The installed guest app's start screen (D99): scan a table QR with the camera. Its own strings (customerScan), its own chunk.
  { path: '/r/scan', errorElement: <LoadCrash />, element: page(<Area name="customerScan"><ScanPage /></Area>) },
  {
    path: '/r/:slug/t/:token',
    errorElement: <LoadCrash />,
    element: page(
      <Area name="customer">
        <CustomerLayout />
      </Area>,
    ),
    children: [
      { index: true, element: page(<Area name="customer"><CustomerMenu /></Area>) },
      { path: 'cart', element: page(<Area name={CHECKOUT_AREAS}><CartPage /></Area>) },
      { path: 'order/:orderId', element: page(<Area name={CHECKOUT_AREAS}><OrderPage /></Area>) },
    ],
  },
];
