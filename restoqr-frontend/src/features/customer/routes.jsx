import { lazy } from 'react';
import { page } from '../../app/lazyPage.jsx';
import Area from '../../components/Area.jsx';

const CustomerMenu = lazy(() => import('./CustomerMenu.jsx'));

// Customer routes (no login, table token in the URL). Owner: P3-13..P3-15.
export const customerRoutes = [{ path: '/r/:slug/t/:token', element: page(<Area name="customer"><CustomerMenu /></Area>) }];
