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
  const [fieldErrors, setFieldErrors] = useState({}); // per-input messages, in the app language (the browser's own are off: noValidate)
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState(null); // set when the password was right but a second factor is owed

  if (signedIn && user && !challenge) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setFieldErrors((errs) => (errs[k] ? { ...errs, [k]: undefined } : errs));
  };

  function validate() {
    const errs = {};
    if (mode === 'email') {
      if (!form.email.trim()) errs.email = t('auth.emailRequired');
      else if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errs.email = t('auth.emailInvalid');
      if (!form.password) errs.password = t('auth.passwordRequired');
    } else {
      if (!form.restaurantSlug.trim()) errs.restaurantSlug = t('auth.restaurantRequired');
      if (!/^\d{4,6}$/.test(form.pin)) errs.pin = t('auth.pinInvalid');
    }
    return errs;
  }

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const errs = validate();
    setFieldErrors(errs);
    const firstBad = Object.keys(errs)[0];
    if (firstBad) {
      e.currentTarget.elements.namedItem(firstBad)?.focus();
      return;
    }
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
              setFieldErrors({});
            }}
            tabs={[
              { id: 'email', label: t('auth.tabEmail') },
              { id: 'pin', label: t('auth.tabPin') },
            ]}
          />

          <form id={panelId(mode)} role="tabpanel" aria-labelledby={`tab-${mode}`} onSubmit={submit} noValidate className="space-y-4">
            {mode === 'email' ? (
              <>
                <Input name="email" label={t('auth.email')} type="email" autoComplete="username" required value={form.email} onChange={set('email')} error={fieldErrors.email} size="lg" />
                <Input name="password" label={t('auth.password')} type="password" autoComplete="current-password" required value={form.password} onChange={set('password')} error={fieldErrors.password} size="lg" />
              </>
            ) : (
              <>
                <Input name="restaurantSlug" label={t('auth.restaurantCode')} autoCapitalize="none" autoCorrect="off" required value={form.restaurantSlug} onChange={set('restaurantSlug')} error={fieldErrors.restaurantSlug} size="lg" />
                <Input
                  name="pin"
                  label={t('auth.pin')}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  required
                  value={form.pin}
                  onChange={set('pin')}
                  error={fieldErrors.pin}
                  size="lg"
                />
              </>
            )}

            <p className="text-sm text-text-2">{t('common.requiredLegend')}</p>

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
