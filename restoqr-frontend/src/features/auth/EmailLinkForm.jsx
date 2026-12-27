import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail } from 'lucide-react';
import { Banner, Button, Input } from '../../components/ui/index.js';
import { authErrorMessage } from './authErrors.js';
import { sendEmailLink } from '../../lib/emailLink.js';
import Enter from './Enter.jsx';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Email-link sign-in or sign-up under the Google button (D55). The visitor types an address, Firebase mails a one-time link, and
 * the link opens `/auth/email`. Shows nothing when the API says email links are off. In register mode `getExtra()` returns the
 * form's values (or `null` after showing its own field errors), which are kept for the link page.
 */
export default function EmailLinkForm({ mode, getExtra, config }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState(null);
  const [error, setError] = useState(null);

  if (!config?.enabled || !config.emailLink) return null;

  async function send(e) {
    e?.preventDefault();
    setError(null);
    const address = email.trim().toLowerCase();
    if (!EMAIL.test(address)) {
      setFieldError(t('auth.emailLink.invalid'));
      return;
    }
    setFieldError(null);
    const extra = mode === 'register' ? getExtra() : {};
    if (extra === null) return;
    setBusy(true);
    try {
      await sendEmailLink({ email: address, mode, extra });
      setSentTo(address);
    } catch (err) {
      setError(authErrorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <Enter>
        <Banner tone="success">
          {t('auth.emailLink.sent', { email: sentTo })}{' '}
          <button type="button" className="font-medium underline underline-offset-4" onClick={() => setSentTo(null)}>
            {t('auth.emailLink.again')}
          </button>
        </Banner>
      </Enter>
    );
  }

  return (
    <div className="space-y-3">
      <Input
        name="emailLink"
        icon={Mail}
        type="email"
        autoComplete="email"
        label={t(mode === 'register' ? 'auth.emailLink.registerLabel' : 'auth.emailLink.loginLabel')}
        hint={t('auth.emailLink.hint')}
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setFieldError(null);
        }}
        error={fieldError}
        onKeyDown={(e) => {
          if (e.key === 'Enter') send(e); // this sits inside the register form, so it cannot be a form of its own
        }}
      />
      <Button variant="secondary" size="lg" loading={busy} onClick={send} className="w-full">
        {t('auth.emailLink.send')}
      </Button>
      {error && (
        <Enter>
          <Banner tone="danger">{error}</Banner>
        </Enter>
      )}
    </div>
  );
}
