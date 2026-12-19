import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore, isSignedIn } from '../../stores/authStore.js';
import { HOME_BY_ROLE } from '../../lib/auth.js';
import { Skeleton } from '../../components/ui/index.js';

// UI-level guard only. The server enforces the same roles on every endpoint; this just avoids
// showing screens a user cannot use. A limited session (temporary password / superadmin without
// 2FA) is sent to the one screen that resolves it, whatever page it asked for.
export default function RequireRole({ roles, children }) {
  const { user, limited } = useAuthStore();
  const signedIn = useAuthStore(isSignedIn);
  const status = useAuthStore((s) => s.status);
  const location = useLocation();
  const { t } = useTranslation();

  if (status === 'loading') {
    return (
      <div role="status" aria-label={t('common.loading')} className="p-6">
        <Skeleton className="h-8 w-48" />
      </div>
    );
  }
  if (!signedIn || !user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (limited === 'password') return <Navigate to="/change-password" replace />;
  if (limited === '2fa') return <Navigate to="/2fa" replace />;
  if (!roles.includes(user.role)) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;
  return children;
}
