import { lazy, Suspense } from 'react';
import Area from '../../components/Area.jsx';
import AuthSkeleton from './AuthSkeleton.jsx';

const ChangePasswordPage = lazy(() => import('./ChangePasswordPage.jsx'));
const TwoFactorPage = lazy(() => import('./TwoFactorPage.jsx'));
const OfflinePage = lazy(() => import('./OfflinePage.jsx'));

const page = (el) => <Suspense fallback={<AuthSkeleton />}>{el}</Suspense>;

// Screens for limited sessions: forced password change (temporary password) and superadmin 2FA enrolment.
// They are NOT wrapped in RequireRole: that guard sends a limited session to exactly these routes, so each page
// checks "signed in" itself. Their strings live in the lazily loaded "auth" area.
export const authRoutes = [
  { path: '/change-password', element: page(<Area name="auth"><ChangePasswordPage /></Area>) },
  { path: '/2fa', element: page(<Area name="auth"><TwoFactorPage /></Area>) },
  { path: '/offline', element: page(<Area name="auth"><OfflinePage /></Area>) }, // target of the chunk-load recovery in lib/pwa.js
];
