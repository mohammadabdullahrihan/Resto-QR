import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { login, pinLogin, HOME_BY_ROLE } from '../../lib/auth.js';
import { useAuthStore } from '../../stores/authStore.js';
import LanguageToggle from '../../components/LanguageToggle.jsx';

const input =
  'w-full rounded-lg border border-stone-300 bg-white px-3 py-3 text-base outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100';

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, status } = useAuthStore();
  const [mode, setMode] = useState('email');
  const [form, setForm] = useState({ email: '', password: '', restaurantSlug: '', pin: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (status !== 'loading' && user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const u =
        mode === 'email'
          ? await login(form.email.trim(), form.password)
          : await pinLogin(form.restaurantSlug.trim(), form.pin);
      navigate(location.state?.from ?? HOME_BY_ROLE[u.role], { replace: true });
    } catch (err) {
      const key = `auth.errors.${err.code}`;
      setError(t(key, { defaultValue: t('auth.errors.default') }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-2 flex justify-end">
        <LanguageToggle />
      </div>
      <h1 className="text-3xl font-bold text-brand-700">{t('app.name')}</h1>
      <p className="mb-8 text-stone-600">{t('app.tagline')}</p>

      <div role="tablist" className="mb-5 grid grid-cols-2 rounded-lg bg-stone-200 p-1 text-sm font-medium">
        {['email', 'pin'].map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className={`rounded-md py-2 ${mode === m ? 'bg-white shadow-sm' : 'text-stone-600'}`}
          >
            {t(m === 'email' ? 'auth.tabEmail' : 'auth.tabPin')}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-4">
        {mode === 'email' ? (
          <>
            <label className="block text-sm font-medium">
              {t('auth.email')}
              <input className={`${input} mt-1`} type="email" autoComplete="username" required value={form.email} onChange={set('email')} />
            </label>
            <label className="block text-sm font-medium">
              {t('auth.password')}
              <input className={`${input} mt-1`} type="password" autoComplete="current-password" required value={form.password} onChange={set('password')} />
            </label>
          </>
        ) : (
          <>
            <label className="block text-sm font-medium">
              {t('auth.restaurantCode')}
              <input className={`${input} mt-1`} autoCapitalize="none" required value={form.restaurantSlug} onChange={set('restaurantSlug')} />
            </label>
            <label className="block text-sm font-medium">
              {t('auth.pin')}
              <input className={`${input} mt-1 tracking-[0.5em]`} inputMode="numeric" pattern="\d{4,6}" maxLength={6} required value={form.pin} onChange={set('pin')} />
            </label>
          </>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-brand-600 py-3 font-medium text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {busy ? t('common.loading') : t('auth.submit')}
        </button>
      </form>
    </main>
  );
}
