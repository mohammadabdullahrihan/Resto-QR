import { lazy } from 'react';
import RequireRole from '../../auth/RequireRole.jsx';
import { page } from '../../../app/lazyPage.jsx';
import Area from '../../../components/Area.jsx';

// Menu, item editor, tables, QR print (A1–A4). Children of AdminLayout: paths are relative ('menu', 'tables', …).
// Owner: the "admin catalog" task (P3-07..P3-09). Keep this file to lazy imports + RequireRole.
// Paths follow 02 §1: /admin/menu, /admin/menu/items/:id (":id" = "new" creates), /admin/tables, /admin/tables/print.
const MenuPage = lazy(() => import('./MenuPage.jsx'));
const ItemEditorPage = lazy(() => import('./ItemEditorPage.jsx'));
const TablesPage = lazy(() => import('./TablesPage.jsx'));
const QrPrintPage = lazy(() => import('./QrPrintPage.jsx'));

const ROLES = ['manager', 'owner'];
const screen = (el) => page(<RequireRole roles={ROLES}><Area name="catalog">{el}</Area></RequireRole>);

export const catalogRoutes = [
  { path: 'menu', element: screen(<MenuPage />) },
  { path: 'menu/items/:id', element: screen(<ItemEditorPage />) },
  { path: 'tables', element: screen(<TablesPage />) },
  { path: 'tables/print', element: screen(<QrPrintPage />) },
];
