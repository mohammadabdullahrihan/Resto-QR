import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Input } from '../../components/ui/index.js';
import ShieldHero from './ShieldHero.jsx';
import Enter from './Enter.jsx';
import { verifyTwoFactor } from '../../lib/auth.js';
import { errorCode, errorMessage } from '../../lib/errors.js';

const APP_CODE = /^\d{6}$/;
const RECOVERY_CODE = /^[0-9a-f]{4}(-?[0-9a-f]{4}){3}$/i;

/**
 * Second step of a superadmin sign-in (docs/02 §2.5): the 6-digit authenticator code, or a recovery code.
 * `onDone(user)` after a successful verify; `onBack(message?)` returns to the password form (also when the
 * 5-minute challenge has expired, with that reason).
 */
export default function TwoFactorStep({ challengeToken, onDone, onBack }) {
  const { t } = useTranslation();
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(0); // bumped on every refused code so the shield rocks

  function switchMode() {
    setRecovery((r) => !r);
    setCode('');
    setFieldError(null);
    setError(null);
  }

  async function submit(e) {
    e.preventDefault();
    const value = code.trim();
    if (!(recovery ? RECOVERY_CODE : APP_CODE).test(value)) {
      setFieldError(t(recovery ? 'auth.twoFactor.invalidRecoveryFormat' : 'auth.twoFactor.invalidFormat'));
      return;
    }
    setFieldError(null);
    setError(null);
    setBusy(true);
    try {
      onDone(await verifyTwoFactor(challengeToken, value));
    } catch (err) {
      if (errorCode(err) === 'CHALLENGE_INVALID') onBack(errorMessage(t, err));
      else {
        setError(errorMessage(t, err));
        setWrong((n) => n + 1);
        setCode('');
        setBusy(false);
      }
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4" aria-labelledby="twofactor-title">
      <div className="flex justify-center">
        <ShieldHero shake={wrong} />
      </div>
      <h2 id="twofactor-title" className="text-2xl font-bold">
        {t('auth.twoFactor.title')}
      </h2>
      <p className="text-text-2">{t(recovery ? 'auth.twoFactor.recoveryIntro' : 'auth.twoFactor.intro')}</p>

      {recovery ? (
        <Input
          key="recovery"
          label={t('auth.twoFactor.recoveryLabel')}
          hint={t('auth.twoFactor.recoveryHint')}
          dir="ltr"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          error={fieldError}
          size="lg"
        />
      ) : (
        <Input
          key="app"
          label={t('auth.twoFactor.codeLabel')}
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          autoComplete="one-time-code"
          dir="ltr"
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))}
          error={fieldError}
          size="lg"
        />
      )}

      {error && (
        <Enter>
          <Banner tone="danger">{error}</Banner>
        </Enter>
      )}

      <Button type="submit" size="lg" className="w-full" loading={busy}>
        {busy ? t('common.loading') : t('auth.twoFactor.submit')}
      </Button>
      <div className="flex flex-col items-start gap-1">
        <Button variant="ghost" onClick={switchMode}>
          {t(recovery ? 'auth.twoFactor.useApp' : 'auth.twoFactor.useRecovery')}
        </Button>
        <Button variant="ghost" onClick={() => onBack()}>
          {t('auth.twoFactor.backToPassword')}
        </Button>
      </div>
    </form>
  );
}
