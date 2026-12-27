import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExternalLink, Store, Tag } from 'lucide-react';
import { HOME_BY_ROLE } from '../../lib/auth.js';
import { useAuthStore, isSignedIn } from '../../stores/authStore.js';
import Area from '../../components/Area.jsx';
import { Banner, buttonClass, Input } from '../../components/ui/index.js';
import { BrandLogo } from '../../components/BrandLogo.jsx';
import { MotionRoot, m } from '../../components/motion/index.js';
import RegisterAside, { RegisterSteps } from './RegisterAside.jsx';
import GoogleSignIn from './GoogleSignIn.jsx';
import EmailLinkForm from './EmailLinkForm.jsx';
import useGoogleConfig from './useGoogleConfig.js';
import AuthSkeleton, { FormSkeleton } from './AuthSkeleton.jsx';
import AuthTopBar, { SkipLink } from './AuthTopBar.jsx';
import Enter from './Enter.jsx';
import useArrivalFocus from './useArrivalFocus.js';
import useDocTitle from './useDocTitle.js';

const CODE = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

function RegisterScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const signedIn = useAuthStore(isSignedIn);
  const status = useAuthStore((s) => s.status);
  const heading = useRef(null);
  const config = useGoogleConfig();
  const form = useRef(null);
  const [values, setValues] = useState({ restaurantName: '', restaurantSlug: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  useDocTitle(t('auth.register.title'));
  useArrivalFocus(heading);

  if (status === 'loading') return <AuthSkeleton />; // the session is still being restored
  if (signedIn && user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  const set = (k) => (e) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    setFieldErrors((errs) => (errs[k] ? { ...errs, [k]: undefined } : errs));
  };

  // The Google button asks for the form's values; invalid ones stay on the page with their messages.
  function getExtra() {
    const name = values.restaurantName.trim();
    const code = values.restaurantSlug.trim().toLowerCase();
    const errs = {};
    if (name.length < 2 || name.length > 80) errs.restaurantName = t('auth.register.nameInvalid');
    if (code && !CODE.test(code)) errs.restaurantSlug = t('auth.register.codeInvalid');
    setFieldErrors(errs);
    const firstBad = Object.keys(errs)[0];
    if (firstBad) {
      form.current?.elements.namedItem(firstBad)?.focus();
      return null;
    }
    return { restaurantName: name, ...(code && { restaurantSlug: code }) };
  }

  return (
    <MotionRoot>
      <SkipLink target="auth-title" />
      <main className="min-h-screen-dvh lg:grid lg:grid-cols-2">
        {/* Brand panel: from lg a flat orange field beside the form (the sign-in screen's twin); phones get the steps under the form. */}
        <aside className="hidden bg-primary p-12 text-primary-text lg:flex lg:flex-col lg:justify-between lg:gap-8">
          <p>
            <Link to="/" aria-label={t('auth.topBar.homeAria')} className="inline-flex rounded-2xl bg-surface px-4 py-3 elevate-soft">
              <BrandLogo size="lg" />
            </Link>
          </p>
          <RegisterAside />
        </aside>

        <div className="flex min-h-screen-dvh flex-col px-5 py-6 lg:px-12">
          <AuthTopBar panel className="mx-auto w-full w-customer lg:mx-0 lg:max-w-none" />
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
              <h1 id="auth-title" ref={heading} tabIndex={-1} className="type-title text-text focus:outline-none">
                {t('auth.register.title')}
              </h1>
              <p className="mb-6 mt-1 text-text-2">{t('auth.register.intro')}</p>

              {config === undefined && <FormSkeleton />}
              {(config === null || config?.enabled === false) && (
                <div className="space-y-4">
                  <Enter>
                    <Banner tone="info">{t('auth.register.off')}</Banner>
                  </Enter>
                  <Link to="/contact" className={buttonClass({ variant: 'primary', size: 'lg' })}>
                    {t('auth.register.contact')}
                  </Link>
                </div>
              )}
              {config?.enabled && (
                <form ref={form} onSubmit={(e) => e.preventDefault()} noValidate className="space-y-4">
                  <Input name="restaurantName" icon={Store} label={t('auth.register.name')} autoComplete="organization" required maxLength={80} value={values.restaurantName} onChange={set('restaurantName')} error={fieldErrors.restaurantName} />
                  <Input
                    name="restaurantSlug"
                    icon={Tag}
                    label={`${t('auth.register.code')} ${t('auth.register.optional')}`}
                    hint={t('auth.register.codeHint')}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    maxLength={40}
                    value={values.restaurantSlug}
                    onChange={set('restaurantSlug')}
                    error={fieldErrors.restaurantSlug}
                  />
                  <p className="text-sm text-text-2">{t('common.requiredLegend')}</p>
                  <GoogleSignIn mode="register" config={config} getExtra={getExtra} onSuccess={(u) => navigate(HOME_BY_ROLE[u.role], { replace: true })} />
                  <EmailLinkForm mode="register" config={config} getExtra={getExtra} />
                  <p className="text-sm text-text-2">{t('auth.register.terms')}</p>
                  {/* The terms are named in the line above; here they can be opened (in a new tab, so the typed name is kept). */}
                  <p className="flex flex-wrap gap-x-4 text-sm">
                    {[
                      ['/terms', 'auth.register.termsLink'],
                      ['/privacy', 'auth.register.privacyLink'],
                    ].map(([to, key]) => (
                      <Link key={to} to={to} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 font-medium text-text underline underline-offset-4">
                        {t(key)}
                        <ExternalLink aria-hidden="true" className="size-4" />
                        <span className="sr-only">{t('auth.newTab')}</span>
                      </Link>
                    ))}
                  </p>
                </form>
              )}
              <p className="mt-6 text-center text-text-2">
                {t('auth.register.haveAccount')}{' '}
                <Link to="/login" className="font-medium text-text underline underline-offset-4">
                  {t('auth.signIn')}
                </Link>
              </p>
            </m.div>

            {/* Phones and tablets: what happens next, since the orange panel is not shown. */}
            <section aria-labelledby="register-next" className="mt-10 space-y-4 lg:hidden">
              <h2 id="register-next" className="type-subheading text-text">
                {t('auth.register.panel.next')}
              </h2>
              <RegisterSteps />
            </section>
          </div>
        </div>
      </main>
    </MotionRoot>
  );
}

export default function RegisterPage() {
  // The strings of this screen live in the lazily loaded "auth" area.
  return (
    <Area name="auth">
      <RegisterScreen />
    </Area>
  );
}
