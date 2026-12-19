import { createBrowserRouter, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import RequireRole from '../features/auth/RequireRole.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { Skeleton } from '../components/ui/index.js';
import { HOME_BY_ROLE } from '../lib/auth.js';

// Each area is its own chunk: customers never download staff/admin code (Dexie, socket.io, the staff
// shell all live behind these boundaries; scripts/check-bundle.mjs enforces the customer budget).
const LoginPage = lazy(() => import('../features/auth/LoginPage.jsx'));
const StaffLayout = lazy(() => import('../components/StaffLayout.jsx'));
const CustomerMenu = lazy(() => import('../features/customer/CustomerMenu.jsx'));
const WaiterHome = lazy(() => import('../features/waiter/WaiterHome.jsx'));
const KitchenHome = lazy(() => import('../features/kitchen/KitchenHome.jsx'));
const CashierHome = lazy(() => import('../features/cashier/CashierHome.jsx'));
const AdminHome = lazy(() => import('../features/admin/AdminHome.jsx'));
const SuperHome = lazy(() => import('../features/super/SuperHome.jsx'));

function Fallback() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('common.loading')} className="space-y-3 p-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

const page = (el) => <Suspense fallback={<Fallback />}>{el}</Suspense>;

function RootRedirect() {
  const { user, status } = useAuthStore();
  if (status === 'loading') return <Fallback />;
  return <Navigate to={user ? HOME_BY_ROLE[user.role] : '/login'} replace />;
}

function NotFound() {
  const { t } = useTranslation();
  return <p className="p-8 text-center text-text-2">{t('pages.notFound')}</p>;
}

export const router = createBrowserRouter([
  { path: '/', element: <RootRedirect /> },
  { path: '/login', element: page(<LoginPage />) },
  // Customers: no login, table token in the URL.
  { path: '/r/:slug/t/:token', element: page(<CustomerMenu />) },
  {
    element: page(<StaffLayout />),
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
