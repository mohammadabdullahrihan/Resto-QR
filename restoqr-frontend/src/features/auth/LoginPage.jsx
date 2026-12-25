import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { login, pinLogin, HOME_BY_ROLE } from '../../lib/auth.js';
import { errorMessage } from '../../lib/errors.js';
import { useAuthStore, isSignedIn } from '../../stores/authStore.js';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import Area from '../../components/Area.jsx';
import { page } from '../../app/lazyPage.jsx';
import TwoFactorStep from './TwoFactorStep.jsx';
import { useRef } from 'react';
import { Check } from 'lucide-react';
import { Banner, Button, buttonClass, Input, Tabs, ThemeToggle, panelId } from '../../components/ui/index.js';
import { BrandLogo } from '../../components/BrandLogo.jsx';
import { Bell, Obj } from '../../components/scene/Solids.jsx';
import { useSceneMotion } from '../../components/scene/useSceneMotion.js';

const LAST_RESTAURANT = 'lastRestaurantCode'; // a restaurant code is not a secret

/** One service bell in 3D (the same flat solids as the home page), white on the orange panel; it follows the pointer a little and rocks now and then. */
function PanelBell() {
  const stage = useRef(null);
  useSceneMotion(stage);
  return (
    <div ref={stage} aria-hidden="true" className="s3-stage s3-stage-sm">
      <div className="s3-world">
        <Obj at="s3-at-bell-sm" motion="s3-float s3-t1">
          <Bell className="s3-m-paper s3-in2" />
        </Obj>
      </div>
    </div>
  );
}

function LoginScreen() {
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
    <main className="min-h-screen-dvh lg:grid lg:grid-cols-2">
      {/* Brand panel: from lg a flat orange field beside the form; on phones the logo row above the form does the job. */}
      <aside data-scene-host className="hidden bg-primary p-12 text-primary-text lg:flex lg:flex-col lg:justify-between">
        <p>
          <span className="inline-flex rounded-2xl bg-surface px-4 py-3">
            <BrandLogo size="lg" />
          </span>
        </p>
        <div className="space-y-8">
          <PanelBell />
          <p className="max-w-md text-4xl font-bold leading-normal">{t('auth.login.panelTitle')}</p>
          <ul className="space-y-4 text-lg">
            {['p1', 'p2', 'p3'].map((k) => (
              <li key={k} className="flex gap-3">
                <Check aria-hidden="true" className="mt-1 size-6 shrink-0" />
                {t(`auth.login.${k}`)}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-base">{t('app.tagline')}</p>
      </aside>

      <div className="flex flex-col px-5 py-6 lg:px-12">
        <div className="mx-auto flex w-full w-customer items-center gap-3 lg:mx-0 lg:max-w-none lg:justify-end">
          <span className="mr-auto lg:hidden">
            <BrandLogo size="md" />
          </span>
          <span className="mr-auto hidden lg:block" />
          <ThemeToggle />
          <LanguageToggle />
        </div>
        <div className="mx-auto flex w-full w-customer flex-1 flex-col justify-center py-8">
          <div className="rounded-3xl bg-surface p-5 md:p-6 lg:bg-transparent lg:p-0">
            <h1 className="type-title text-text">{t('auth.signIn')}</h1>
            <p className="mb-5 mt-1 text-text-2">{t('auth.login.welcome')}</p>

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

              <p className="mb-4 text-sm text-text-2">{t(mode === 'email' ? 'auth.login.emailHint' : 'auth.login.pinHint')}</p>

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
          </div>
          <p className="mt-4 text-center text-sm text-text-2">{t('auth.login.noAccount')}</p>
          <div className="mt-2 flex justify-center">
            <Link to="/" className={buttonClass({ variant: 'ghost' })}>
              {t('auth.login.back')}
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  // The strings of this screen live in the lazily loaded "auth" area (loaded once, before the form shows).
  return (
    <Area name="auth">
      <LoginScreen />
    </Area>
  );
}
