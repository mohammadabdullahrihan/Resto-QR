import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { login, pinLogin, HOME_BY_ROLE } from '../../lib/auth.js';
import { errorMessage } from '../../lib/errors.js';
import { useAuthStore, isSignedIn } from '../../stores/authStore.js';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import Area from '../../components/Area.jsx';
import { page } from '../../app/lazyPage.jsx';
import TwoFactorStep from './TwoFactorStep.jsx';
import { Banner, Button, Input, Tabs, ThemeToggle, panelId } from '../../components/ui/index.js';

const LAST_RESTAURANT = 'lastRestaurantCode'; // a restaurant code is not a secret

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const signedIn = useAuthStore(isSignedIn);
  const [mode, setMode] = useState('email');
  const [form, setForm] = useState({ email: '', password: '', restaurantSlug: localStorage.getItem(LAST_RESTAURANT) ?? '', pin: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState(null); // set when the password was right but a second factor is owed

  if (signedIn && user && !challenge) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const u = mode === 'email' ? await login(form.email.trim(), form.password) : await pinLogin(form.restaurantSlug.trim(), form.pin);
      if (u.twoFactorRequired) {
        setChallenge(u.challengeToken);
        setForm((f) => ({ ...f, password: '' })); // the password is not needed any more
        return;
      }
      if (mode === 'pin') localStorage.setItem(LAST_RESTAURANT, form.restaurantSlug.trim());
      navigate(location.state?.from ?? HOME_BY_ROLE[u.role], { replace: true });
    } catch (err) {
      setError(errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen-dvh w-customer flex-col justify-center px-5 py-10">
      <div className="mb-2 flex justify-end gap-1">
        <ThemeToggle />
        <LanguageToggle />
      </div>
      <h1 className="text-3xl font-bold text-primary">{t('app.name')}</h1>
      <p className="mb-8 text-text-2">{t('app.tagline')}</p>

      {challenge ? (
        // The strings of the 2FA step live in the lazily loaded "auth" area.
        page(
          <Area name="auth">
            <TwoFactorStep
              challengeToken={challenge}
              onDone={(u) => navigate(location.state?.from ?? HOME_BY_ROLE[u.role], { replace: true })}
              onBack={(message) => {
                setChallenge(null);
                setError(message ?? null);
              }}
            />
          </Area>,
        )
      ) : (
        <>
          <Tabs
            className="mb-5"
            label={t('auth.signIn')}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
            }}
            tabs={[
              { id: 'email', label: t('auth.tabEmail') },
              { id: 'pin', label: t('auth.tabPin') },
            ]}
          />

          <form id={panelId(mode)} role="tabpanel" aria-labelledby={`tab-${mode}`} onSubmit={submit} className="space-y-4">
            {mode === 'email' ? (
              <>
                <Input label={t('auth.email')} type="email" autoComplete="username" required value={form.email} onChange={set('email')} size="lg" />
                <Input label={t('auth.password')} type="password" autoComplete="current-password" required value={form.password} onChange={set('password')} size="lg" />
              </>
            ) : (
              <>
                <Input label={t('auth.restaurantCode')} autoCapitalize="none" autoCorrect="off" required value={form.restaurantSlug} onChange={set('restaurantSlug')} size="lg" />
                <Input
                  label={t('auth.pin')}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  pattern="\d{4,6}"
                  maxLength={6}
                  required
                  value={form.pin}
                  onChange={set('pin')}
                  size="lg"
                />
              </>
            )}

            {error && <Banner tone="danger">{error}</Banner>}

            <Button type="submit" size="lg" className="w-full" loading={busy}>
              {busy ? t('common.loading') : t('auth.submit')}
            </Button>
          </form>
        </>
      )}
    </main>
  );
}
