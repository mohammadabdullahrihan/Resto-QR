import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Banner } from '../../components/ui/index.js';
import Enter from './Enter.jsx';
import { errorCode } from '../../lib/errors.js';
import { authErrorMessage } from './authErrors.js';
import { googleIdToken } from '../../lib/googleAuth.js';
import { loginWithGoogle, registerWithGoogle } from '../../lib/auth.js';
import GoogleButton from './GoogleButton.jsx';
import Turnstile from './Turnstile.jsx';

/**
 * Google sign-in (mode "login") or sign-up (mode "register") with the Cloudflare check beneath it (D54). Shows nothing when Google
 * sign-in is off or the API cannot be reached, so the email form is never blocked by it. In register mode `getExtra()` returns the
 * form's values (or `null` after showing its own field errors), and the visitor is signed in as the owner of the new restaurant.
 */
export default function GoogleSignIn({ mode, getExtra, onSuccess, config }) {
  const { t } = useTranslation();
  const [captcha, setCaptcha] = useState(null);
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null); // { code, text }

  if (!config?.enabled) return null;
  const needsCaptcha = Boolean(config.turnstileSiteKey);

  async function click() {
    setError(null);
    const extra = mode === 'register' ? getExtra() : {};
    if (extra === null) return;
    setBusy(true);
    try {
      const idToken = await googleIdToken();
      const user = mode === 'register' ? await registerWithGoogle({ idToken, captchaToken: captcha, ...extra }) : await loginWithGoogle(idToken, captcha);
      onSuccess(user);
    } catch (err) {
      const code = errorCode(err);
      if (code !== 'GOOGLE_CANCELLED') setError({ code, text: authErrorMessage(t, err) });
      setCaptcha(null); // a token works once
      setResetKey((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {needsCaptcha && <Turnstile siteKey={config.turnstileSiteKey} onToken={setCaptcha} resetKey={resetKey} />}
      <GoogleButton onClick={click} loading={busy} disabled={needsCaptcha && !captcha}>
        {t(mode === 'register' ? 'auth.google.register' : 'auth.google.login')}
      </GoogleButton>
      {needsCaptcha && !captcha && !busy && <p className="text-center text-sm text-text-2">{t('auth.google.checking')}</p>}
      {error && (
        <Enter>
          <Banner tone="danger">
            {error.text}
            {error.code === 'GOOGLE_NOT_REGISTERED' && (
              <>
                {' '}
                <Link to="/register" className="font-medium underline underline-offset-4">
                  {t('auth.google.goRegister')}
                </Link>
              </>
            )}
            {error.code === 'ALREADY_REGISTERED' && (
              <>
                {' '}
                <Link to="/login" className="font-medium underline underline-offset-4">
                  {t('auth.google.goLogin')}
                </Link>
              </>
            )}
          </Banner>
        </Enter>
      )}
    </div>
  );
}
