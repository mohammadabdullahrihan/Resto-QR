import { createBrowserRouter, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import RequireRole from '../features/auth/RequireRole.jsx';
import LoginPage from '../features/auth/LoginPage.jsx';
import StaffLayout from '../components/StaffLayout.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { HOME_BY_ROLE } from '../lib/auth.js';

// Each area is its own chunk: customers never download staff/admin code.
const CustomerMenu = lazy(() => import('../features/customer/CustomerMenu.jsx'));
const WaiterHome = lazy(() => import('../features/waiter/WaiterHome.jsx'));
const KitchenHome = lazy(() => import('../features/kitchen/KitchenHome.jsx'));
const CashierHome = lazy(() => import('../features/cashier/CashierHome.jsx'));
const AdminHome = lazy(() => import('../features/admin/AdminHome.jsx'));
const SuperHome = lazy(() => import('../features/super/SuperHome.jsx'));

function Fallback() {
  const { t } = useTranslation();
  return <p className="p-8 text-center text-stone-500">{t('common.loading')}</p>;
}

const page = (el) => <Suspense fallback={<Fallback />}>{el}</Suspense>;

function RootRedirect() {
  const { user, status } = useAuthStore();
  if (status === 'loading') return <Fallback />;
  return <Navigate to={user ? HOME_BY_ROLE[user.role] : '/login'} replace />;
}

function NotFound() {
  const { t } = useTranslation();
  return <p className="p-8 text-center text-stone-600">{t('pages.notFound')}</p>;
}

export const router = createBrowserRouter([
  { path: '/', element: <RootRedirect /> },
  { path: '/login', element: <LoginPage /> },
  // Customers: no login, table token in the URL.
  { path: '/r/:slug/t/:token', element: page(<CustomerMenu />) },
  {
    element: <StaffLayout />,
    children: [
      { path: '/staff/waiter', element: <RequireRole roles={['waiter', 'manager', 'owner']}>{page(<WaiterHome />)}</RequireRole> },
      { path: '/staff/kitchen', element: <RequireRole roles={['kitchen', 'manager', 'owner']}>{page(<KitchenHome />)}</RequireRole> },
      { path: '/staff/cashier', element: <RequireRole roles={['cashier', 'manager', 'owner']}>{page(<CashierHome />)}</RequireRole> },
      { path: '/admin', element: <RequireRole roles={['manager', 'owner']}>{page(<AdminHome />)}</RequireRole> },
      { path: '/super', element: <RequireRole roles={['superadmin']}>{page(<SuperHome />)}</RequireRole> },
    ],
  },
  { path: '*', element: <NotFound /> },
]);
