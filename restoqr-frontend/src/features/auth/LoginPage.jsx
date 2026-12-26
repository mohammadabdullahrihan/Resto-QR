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
import { Check } from 'lucide-react';
import { KeyRound, Lock, Mail, Store } from 'lucide-react';
import { Banner, Button, buttonClass, Input, Tabs, ThemeToggle, panelId } from '../../components/ui/index.js';
import { BrandLogo } from '../../components/BrandLogo.jsx';
import { MotionRoot, m } from '../../components/motion/index.js';
import LoginArt from './LoginArt.jsx';

const LAST_RESTAURANT = 'lastRestaurantCode'; // a restaurant code is not a secret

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
    <MotionRoot>
    <main className="min-h-screen-dvh lg:grid lg:grid-cols-2">
      {/* Brand panel: from lg a flat orange field beside the form; on phones the logo row above the form does the job. */}
      <aside className="hidden bg-primary p-12 text-primary-text lg:flex lg:flex-col lg:justify-between lg:gap-8">
        <p>
          <span className="inline-flex rounded-2xl bg-surface px-4 py-3 elevate-soft">
            <BrandLogo size="lg" />
          </span>
        </p>
        <div aria-hidden="true">
          <LoginArt />
        </div>
        <div className="space-y-6">
          <p className="max-w-md text-3xl font-bold leading-normal">{t('auth.login.panelTitle')}</p>
          <ul className="space-y-3 text-base">
            {['p1', 'p2', 'p3'].map((k) => (
              <li key={k} className="flex items-start gap-3">
                <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-text/15">
                  <Check className="size-4" />
                </span>
                <span className="pt-1">{t(`auth.login.${k}`)}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="flex min-h-screen-dvh flex-col px-5 py-6 lg:px-12">
        <div className="mx-auto flex w-full w-customer items-center gap-3 lg:mx-0 lg:max-w-none lg:justify-end">
          <span className="mr-auto lg:hidden">
            <BrandLogo size="md" />
          </span>
          <span className="mr-auto hidden lg:block" />
          <ThemeToggle />
          <LanguageToggle />
        </div>
        <div className="mx-auto flex w-full w-customer flex-1 flex-col justify-center py-8">
          <m.div
            className="surface-soft relative mt-8 p-5 pt-10 md:p-6 md:pt-10 lg:mt-0 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.2, 0, 0, 1] }}
          >
            <img
              src="/brand/dishes/kacchi-biryani.webp"
              width={320}
              height={320}
              alt=""
              decoding="async"
              className="absolute -top-8 right-6 size-16 rounded-full border-4 border-surface bg-surface object-cover elevate-soft lg:hidden"
            />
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
                    <Input name="email" icon={Mail} label={t('auth.email')} type="email" autoComplete="username" required value={form.email} onChange={set('email')} error={fieldErrors.email} size="lg" />
                    <Input name="password" icon={Lock} label={t('auth.password')} type="password" autoComplete="current-password" required value={form.password} onChange={set('password')} error={fieldErrors.password} size="lg" />
                  </>
                ) : (
                  <>
                    <Input name="restaurantSlug" icon={Store} label={t('auth.restaurantCode')} autoCapitalize="none" autoCorrect="off" required value={form.restaurantSlug} onChange={set('restaurantSlug')} error={fieldErrors.restaurantSlug} size="lg" />
                    <Input
                      name="pin"
                      icon={KeyRound}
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
          </m.div>
          <p className="mt-4 text-center text-sm text-text-2">{t('auth.login.noAccount')}</p>
          <div className="mt-2 flex justify-center">
            <Link to="/" className={buttonClass({ variant: 'ghost' })}>
              {t('auth.login.back')}
            </Link>
          </div>
        </div>
      </div>
    </main>
    </MotionRoot>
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
