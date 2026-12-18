import { Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../stores/authStore.js';
import { logout } from '../lib/auth.js';
import LanguageToggle from './LanguageToggle.jsx';
import OfflineBadge from './OfflineBadge.jsx';

export default function StaffLayout() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  return (
    <div className="min-h-screen">
      <header className="flex items-center gap-3 border-b border-stone-200 bg-white px-4 py-3">
        <span className="font-bold text-brand-700">{t('app.name')}</span>
        <OfflineBadge />
        <div className="ml-auto flex items-center gap-2 text-sm">
          {user && (
            <span className="text-stone-600">
              {user.name} · {t(`roles.${user.role}`)}
            </span>
          )}
          <LanguageToggle />
          <button
            type="button"
            className="rounded-md px-2 py-1 text-stone-700 hover:bg-stone-100"
            onClick={async () => {
              await logout();
              navigate('/login', { replace: true });
            }}
          >
            {t('common.logout')}
          </button>
        </div>
      </header>
      <main className="p-4">
        <Outlet />
      </main>
    </div>
  );
}
