import { createBrowserRouter, Navigate } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { useAuthStore } from '../stores/authStore.js';
import { HOME_BY_ROLE } from '../lib/nav.js';
import { authRoutes } from '../features/auth/routes.jsx';
import { customerRoutes } from '../features/customer/routes.jsx';
import { marketingRoutes } from '../features/marketing/routes.jsx';
import { SiteSkeleton } from '../features/marketing/PageSkeleton.jsx';
import AuthSkeleton from '../features/auth/AuthSkeleton.jsx';

// Each area owns its route list (features/<area>/routes.jsx: lazy imports + RequireRole only, nothing heavy),
// so areas never edit this file. The staff, admin and super trees are not even listed here: they are patched in
// by `patchRoutesOnNavigation` the first time someone opens /staff, /admin or /super (app/staffRoutes.jsx), so
// customers never download them or the code they pull in (Dexie, socket.io, the staff shell).
// scripts/check-bundle.mjs enforces the customer budget.
const LoginPage = lazy(() => import('../features/auth/LoginPage.jsx'));
const RegisterPage = lazy(() => import('../features/auth/RegisterPage.jsx'));
const EmailLinkPage = lazy(() => import('../features/auth/EmailLinkPage.jsx'));

const MarketingLayout = lazy(() => import('../features/marketing/MarketingLayout.jsx'));

// Public pages and sign-in screens wait behind a skeleton of their own shape (not the generic two blocks), so the page does not pop in.
const publicPage = (el) => <Suspense fallback={<SiteSkeleton />}>{el}</Suspense>;
const authPage = (el) => <Suspense fallback={<AuthSkeleton />}>{el}</Suspense>;

// A staff member who added RestoQR to the home screen opens it in standalone mode: that is a work tool, not a
// brochure, so it goes straight to the login screen.
const isInstalledApp = () => window.matchMedia?.('(display-mode: standalone)').matches === true || window.navigator.standalone === true;

// Every public page (/, /features, /how-it-works, /pricing, /about, /contact, /privacy, /terms, /guest-privacy, /guest-terms) goes through this guard before anything of the site loads.
function PublicGate() {
  const { user, status } = useAuthStore();
  if (status === 'loading') return <SiteSkeleton />;
  if (user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;
  if (isInstalledApp()) return <Navigate to="/login" replace />;
  return publicPage(<MarketingLayout />);
}

const NotFound = lazy(() => import('./NotFound.jsx'));

const STAFF_PATH = /^\/(staff|admin|super)(\/|$)/;

export const router = createBrowserRouter(
  [
    { element: <PublicGate />, children: marketingRoutes }, // the public site, eight pages in one layout (docs/02 §4.0)
    { path: '/login', element: authPage(<LoginPage />) },
    { path: '/auth/email', element: authPage(<EmailLinkPage />) }, // where the email-link mail lands (D55)
    { path: '/register', element: authPage(<RegisterPage />) }, // a restaurant opens its own account with Google (D54)
    ...authRoutes, // forced password change, superadmin 2FA (limited sessions)
    ...customerRoutes, // no login: the table token is in the URL
    { path: '*', element: authPage(<NotFound />) },
  ],
  {
    async patchRoutesOnNavigation({ path, patch }) {
      if (!STAFF_PATH.test(path)) return;
      const { staffRoutes } = await import('./staffRoutes.jsx');
      patch(null, staffRoutes);
    },
  },
);
