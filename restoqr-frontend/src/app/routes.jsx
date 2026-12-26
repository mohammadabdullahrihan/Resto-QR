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
import { marketingRoutes } from '../features/marketing/routes.jsx';

// Each area owns its route list (features/<area>/routes.jsx: lazy imports + RequireRole only, nothing heavy),
// so areas never edit this file. The staff, admin and super trees are not even listed here: they are patched in
// by `patchRoutesOnNavigation` the first time someone opens /staff, /admin or /super (app/staffRoutes.jsx), so
// customers never download them or the code they pull in (Dexie, socket.io, the staff shell).
// scripts/check-bundle.mjs enforces the customer budget.
const LoginPage = lazy(() => import('../features/auth/LoginPage.jsx'));

const MarketingLayout = lazy(() => import('../features/marketing/MarketingLayout.jsx'));

// A staff member who added RestoQR to the home screen opens it in standalone mode: that is a work tool, not a
// brochure, so it goes straight to the login screen.
const isInstalledApp = () => window.matchMedia?.('(display-mode: standalone)').matches === true || window.navigator.standalone === true;

// Every public page (/, /features, /how-it-works, /pricing, /about, /contact, /privacy, /terms) goes through this guard before anything of the site loads.
function PublicGate() {
  const { user, status } = useAuthStore();
  if (status === 'loading') return <Fallback />;
  if (user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;
  if (isInstalledApp()) return <Navigate to="/login" replace />;
  return page(<MarketingLayout />);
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

const STAFF_PATH = /^\/(staff|admin|super)(\/|$)/;

export const router = createBrowserRouter(
  [
    { element: <PublicGate />, children: marketingRoutes }, // the public site, eight pages in one layout (docs/02 §4.0)
    { path: '/login', element: page(<LoginPage />) },
    ...authRoutes, // forced password change, superadmin 2FA (limited sessions)
    ...customerRoutes, // no login: the table token is in the URL
    { path: '*', element: <NotFound /> },
  ],
  {
    async patchRoutesOnNavigation({ path, patch }) {
      if (!STAFF_PATH.test(path)) return;
      const { staffRoutes } = await import('./staffRoutes.jsx');
      patch(null, staffRoutes);
    },
  },
);
