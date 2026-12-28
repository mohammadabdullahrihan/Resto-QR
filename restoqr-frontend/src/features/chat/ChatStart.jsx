import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Input } from '../../components/ui/index.js';
import { errorMessage, fieldErrors } from '../../lib/errors.js';
import { startChat } from './chatApi.js';
import { validateStart } from './chatRules.js';

// Step 1 of the chat (docs/02 H11): the visitor's name and phone, checked with the contact form's rules, then POST /public/chat/start. `website` is
// the same bot trap as the contact form: out of sight, out of the tab order, sent empty. The server saves the lead and answers { chatToken }.

const FIELDS = ['name', 'phone'];

export default function ChatStart({ initial, expired, onStarted, onNavigate }) {
  const { t, i18n } = useTranslation();
  const [values, setValues] = useState({ name: initial?.name ?? '', phone: initial?.phone ?? '', website: '' });
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState(null);

  const problems = validateStart(values);
  const shown = (field) => {
    const key = (touched[field] || submitted) && problems[field];
    if (key) return t(`chat.start.errors.${key}`);
    return serverErrors[field] ? t('chat.start.errors.server') : undefined;
  };
  const change = (field) => (e) => {
    const next = e.target.value;
    setValues((v) => ({ ...v, [field]: next }));
    setServerErrors((s) => ({ ...s, [field]: false }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (sending) return;
    setSubmitted(true);
    setFailure(null);
    const first = FIELDS.find((f) => problems[f]);
    if (first) {
      form.elements.namedItem(first)?.focus();
      return;
    }
    setSending(true);
    const name = values.name.trim();
    const phone = values.phone.trim();
    try {
      const res = await startChat({ name, phone, lang: i18n.language === 'en' ? 'en' : 'bn', website: values.website });
      if (typeof res?.chatToken !== 'string' || !res.chatToken) throw new Error('no token');
      onStarted({ name, phone, chatToken: res.chatToken });
    } catch (err) {
      setSending(false);
      const bad = FIELDS.filter((f) => fieldErrors(err)[f] !== undefined);
      if (bad.length) {
        setServerErrors(Object.fromEntries(bad.map((f) => [f, true])));
        setTimeout(() => form.elements.namedItem(bad[0])?.focus(), 0);
      }
      setFailure(errorMessage(t, err));
    }
  };

  return (
    <form onSubmit={submit} noValidate aria-labelledby="chat-start-title" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
      <div>
        <h3 id="chat-start-title" className="type-subheading text-text">
          {t('chat.start.title')}
        </h3>
        <p className="mt-1 text-sm text-text-2">{t('chat.start.lead')}</p>
      </div>
      {expired && <Banner tone="info">{t('chat.start.expired')}</Banner>}
      <Input
        name="name"
        label={t('chat.start.name')}
        required
        autoComplete="name"
        value={values.name}
        onChange={change('name')}
        onBlur={() => setTouched((x) => ({ ...x, name: true }))}
        error={shown('name')}
        disabled={sending}
        data-autofocus
      />
      <Input
        name="phone"
        label={t('chat.start.phone')}
        hint={t('chat.start.phoneHint')}
        required
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={values.phone}
        onChange={change('phone')}
        onBlur={() => setTouched((x) => ({ ...x, phone: true }))}
        error={shown('phone')}
        disabled={sending}
      />
      {/* The trap: off-screen, out of the tab order, hidden from assistive tech. People never fill it; bots do. */}
      <div aria-hidden="true" className="sr-only">
        <input type="text" name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={change('website')} />
      </div>
      {failure && <Banner tone="danger">{failure}</Banner>}
      <Button type="submit" size="lg" className="w-full" loading={sending}>
        {t('chat.start.submit')}
      </Button>
      <p className="text-sm text-text-2">
        {t('chat.start.consent')}{' '}
        <Link to="/privacy" onClick={onNavigate} className="inline-flex min-h-6 items-center font-medium text-primary underline underline-offset-4">
          {t('chat.start.consentLink')}
        </Link>
      </p>
    </form>
  );
}
