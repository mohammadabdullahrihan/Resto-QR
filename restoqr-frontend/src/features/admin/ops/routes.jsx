import { lazy } from 'react';
import { page } from '../../../app/lazyPage.jsx';
import Area from '../../../components/Area.jsx';

const AdminHome = lazy(() => import('../AdminHome.jsx'));

// Dashboard, refunds, reports, audit, staff, settings (A0, A5–A9). Children of AdminLayout; paths are relative.
// Owner: the "admin ops" task (P3-06, P3-10..P3-12). Keep this file to lazy imports + RequireRole.
export const opsRoutes = [{ index: true, element: page(<Area name="ops"><AdminHome /></Area>) }];
