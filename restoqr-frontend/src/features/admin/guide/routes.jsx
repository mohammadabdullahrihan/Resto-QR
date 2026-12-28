import { lazy } from 'react';
import { page } from '../../../app/lazyPage.jsx';
import Area from '../../../components/Area.jsx';

const GuidePage = lazy(() => import('./GuidePage.jsx'));

// The Restaurant guide (A12, D77), a child of AdminLayout: owner and manager (the /admin shell already guards both). Its strings are their own area, `guide`.
export const guideRoutes = [{ path: 'guide', element: page(<Area name="guide"><GuidePage /></Area>) }];
