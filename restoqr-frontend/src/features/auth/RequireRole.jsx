import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore.js';
import { HOME_BY_ROLE } from '../../lib/auth.js';

// UI-level guard only. The server enforces the same roles on every endpoint; this just avoids
// showing screens a user cannot use.
export default function RequireRole({ roles, children }) {
  const { user, status } = useAuthStore();
  const location = useLocation();
  const { t } = useTranslation();

  if (status === 'loading') return <p className="p-8 text-center text-stone-500">{t('common.loading')}</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) {
    return (
      <div className="p-8 text-center">
        <p className="mb-4 text-stone-700">{t('pages.forbidden')}</p>
        <Navigate to={HOME_BY_ROLE[user.role]} replace />
      </div>
    );
  }
  return children;
}
