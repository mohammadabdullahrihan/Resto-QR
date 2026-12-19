import { createBrowserRouter, Link, Navigate } from 'react-router-dom';
import { lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchX } from 'lucide-react';
import { EmptyState, buttonClass } from '../components/ui/index.js';
import { useAuthStore } from '../stores/authStore.js';
import { HOME_BY_ROLE } from '../lib/nav.js';
import { Fallback, page } from './lazyPage.jsx';
import { authRoutes } from '../features/auth/routes.jsx';
import { customerRoutes } from '../features/customer/routes.jsx';
import { adminRoutes } from '../features/admin/routes.jsx';
import { waiterRoutes } from '../features/waiter/routes.jsx';
import { kitchenRoutes } from '../features/kitchen/routes.jsx';
import { cashierRoutes } from '../features/cashier/routes.jsx';
import { superRoutes } from '../features/super/routes.jsx';

// Each area owns its route list (features/<area>/routes.jsx: lazy imports + RequireRole only, nothing heavy),
// so areas never edit this file. Everything below is its own chunk: customers never download staff/admin
// code (Dexie, socket.io, the staff shell); scripts/check-bundle.mjs enforces the customer budget.
const LoginPage = lazy(() => import('../features/auth/LoginPage.jsx'));
const StaffLayout = lazy(() => import('../components/StaffLayout.jsx'));

function RootRedirect() {
  const { user, status } = useAuthStore();
  if (status === 'loading') return <Fallback />;
  return <Navigate to={user ? HOME_BY_ROLE[user.role] : '/login'} replace />;
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <EmptyState
      page
      as="h1"
      icon={SearchX}
      title={t('pages.notFound')}
      body={t('pages.notFoundBody')}
      action={
        <Link to="/" className={buttonClass({ variant: 'secondary' })}>
          {t('common.home')}
        </Link>
      }
    />
  );
}

export const router = createBrowserRouter([
  { path: '/', element: <RootRedirect /> },
  { path: '/login', element: page(<LoginPage />) },
  ...authRoutes, // forced password change, superadmin 2FA (limited sessions)
  ...customerRoutes, // no login: the table token is in the URL
  {
    element: page(<StaffLayout />),
    children: [...adminRoutes, ...waiterRoutes, ...kitchenRoutes, ...cashierRoutes, ...superRoutes],
  },
  { path: '*', element: <NotFound /> },
]);
