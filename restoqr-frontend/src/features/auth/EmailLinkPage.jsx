import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Mail } from 'lucide-react';
import { HOME_BY_ROLE, loginWithGoogle, registerWithGoogle } from '../../lib/auth.js';
import { useAuthStore, isSignedIn } from '../../stores/authStore.js';
import { clearEmailLink, emailLinkIdToken, isEmailLink, pendingEmailLink } from '../../lib/emailLink.js';
import { authErrorMessage } from './authErrors.js';
import Area from '../../components/Area.jsx';
import { Banner, Button, buttonClass, Input } from '../../components/ui/index.js';
import AuthShell from './AuthShell.jsx';
import { FormSkeleton } from './AuthSkeleton.jsx';
import Enter from './Enter.jsx';
import Turnstile from './Turnstile.jsx';
import useGoogleConfig from './useGoogleConfig.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** `/auth/email` (D55): where the link in the mail lands. The visitor finishes the sign-in (or the sign-up) with one button. */
function EmailLinkScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const signedIn = useAuthStore(isSignedIn);
  const config = useGoogleConfig();
  const [pending] = useState(pendingEmailLink); // read once: the address (and a sign-up's restaurant name) kept when the link was asked for
  const [isLink, setIsLink] = useState(undefined); // undefined = still checking
  const [email, setEmail] = useState(pending?.email ?? '');
  const [fieldError, setFieldError] = useState(null);
  const [captcha, setCaptcha] = useState(null);
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!config?.enabled) return;
    let alive = true;
    isEmailLink()
      .then((ok) => alive && setIsLink(ok))
      .catch(() => alive && setIsLink(false));
    return () => {
      alive = false;
    };
  }, [config]);

  if (signedIn && user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  const needsCaptcha = Boolean(config?.turnstileSiteKey);
  const registering = pending?.mode === 'register' && Boolean(pending.restaurantName);

  async function finish(e) {
    e.preventDefault();
    setError(null);
    const address = email.trim().toLowerCase();
    if (!EMAIL.test(address)) {
      setFieldError(t('auth.emailLink.invalid'));
      return;
    }
    setFieldError(null);
    setBusy(true);
    try {
      const idToken = await emailLinkIdToken(address);
      const signedInUser = registering
        ? await registerWithGoogle({ idToken, captchaToken: captcha, restaurantName: pending.restaurantName, ...(pending.restaurantSlug && { restaurantSlug: pending.restaurantSlug }) })
        : await loginWithGoogle(idToken, captcha);
      clearEmailLink();
      navigate(HOME_BY_ROLE[signedInUser.role], { replace: true });
    } catch (err) {
      setError(authErrorMessage(t, err));
      setCaptcha(null); // a token works once
      setResetKey((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <Link to={registering ? '/register' : '/login'} className={buttonClass({ variant: 'secondary', size: 'lg' })}>
      {t(registering ? 'auth.emailLink.backRegister' : 'auth.emailLink.backLogin')}
    </Link>
  );

  return (
    <AuthShell title={t('auth.emailLink.title')} intro={t('auth.emailLink.intro')} scene="plate">
      {(config === undefined || (config?.enabled && isLink === undefined)) && <FormSkeleton fields={1} />}
      {(config === null || config?.enabled === false) && (
        <div className="space-y-4">
          <Enter>
            <Banner tone="info">{t('auth.emailLink.off')}</Banner>
          </Enter>
          {back}
        </div>
      )}
      {config?.enabled && isLink === false && (
        <div className="space-y-4">
          <Enter>
            <Banner tone="warning">{t('auth.emailLink.notLink')}</Banner>
          </Enter>
          {back}
        </div>
      )}
      {config?.enabled && isLink && (
        <form onSubmit={finish} noValidate className="space-y-4">
          {pending ? (
            <p className="text-text-2">{t('auth.emailLink.signingAs', { email: pending.email })}</p>
          ) : (
            <Input name="email" icon={Mail} type="email" autoComplete="email" label={t('auth.emailLink.confirmEmail')} hint={t('auth.emailLink.confirmHint')} required value={email} onChange={(e) => setEmail(e.target.value)} error={fieldError} />
          )}
          {needsCaptcha && <Turnstile siteKey={config.turnstileSiteKey} onToken={setCaptcha} resetKey={resetKey} />}
          <Button type="submit" size="lg" loading={busy} disabled={needsCaptcha && !captcha} className="w-full">
            {t(registering ? 'auth.emailLink.finishRegister' : 'auth.emailLink.finishLogin')}
          </Button>
          {needsCaptcha && !captcha && !busy && <p className="text-center text-sm text-text-2">{t('auth.google.checking')}</p>}
          {error && (
            <Enter>
              <Banner tone="danger">
                {error} {''}
                <Link to="/login" className="font-medium underline underline-offset-4">
                  {t('auth.emailLink.backLogin')}
                </Link>
              </Banner>
            </Enter>
          )}
        </form>
      )}
    </AuthShell>
  );
}

export default function EmailLinkPage() {
  // The strings of this screen live in the lazily loaded "auth" area.
  return (
    <Area name="auth">
      <EmailLinkScreen />
    </Area>
  );
}
