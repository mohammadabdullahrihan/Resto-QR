import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2 } from 'lucide-react';
import { Banner, Button, Input, Textarea, cx } from '../../components/ui/index.js';
import { DUR, EASE, SPRING, m } from '../../components/motion/index.js';
import { publicApi } from '../../lib/api.js';
import { errorCode, errorMessage, fieldErrors } from '../../lib/errors.js';
import { ContactButtons, Rise, SOFT_CARD } from './blocks.jsx';
import { Plate } from './HeroPhones.jsx';
import { CONTACT } from './site.js';
import { MESSAGE_MAX, validateContact } from './contactRules.js';

// The contact form (docs/02 §4.0 H6, D43). POST /public/contact, no sign-in, nothing is emailed: a message lands in the super admin's
// inbox. The same limits as the server (name 2-80, phone 8-15 digits, email <= 120, restaurant <= 80, message 10-1000) are checked here
// first. `website` is a trap for bots: a real person never sees it, and it is sent empty.

const EMPTY = { name: '', phone: '', email: '', restaurantName: '', message: '', website: '' };
const FIELDS = ['name', 'phone', 'email', 'restaurantName', 'message'];
function Sent({ onAgain }) {
  const { t } = useTranslation();
  const heading = useRef(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="space-y-4 py-4 text-center md:py-8">
      <m.div data-motion initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING}>
        <CheckCircle2 aria-hidden="true" className="mx-auto size-16 text-success" />
      </m.div>
      <h2 ref={heading} tabIndex={-1} className="text-2xl font-bold leading-normal text-text focus:outline-none">
        {t('marketing.contact.form.successTitle')}
      </h2>
      <p className="text-lg text-text-2">{t('marketing.contact.form.successBody')}</p>
      {CONTACT && (
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <ContactButtons size="md" />
        </div>
      )}
      <Button variant="ghost" onClick={onAgain}>
        {t('marketing.contact.form.again')}
      </Button>
    </div>
  );
}

export default function ContactForm() {
  const { t, i18n } = useTranslation();
  const [values, setValues] = useState(EMPTY);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | sending | sent
  const [failure, setFailure] = useState(null); // the banner: { text, keep }

  const problems = validateContact(values);
  const shown = (f) => {
    const key = (touched[f] || submitted) && problems[f];
    if (key) return t(`marketing.contact.form.errors.${key}`);
    if (serverErrors[f]) return t('marketing.contact.form.errors.server');
    return undefined;
  };

  const change = (f) => (e) => {
    const next = e.target.value;
    setValues((v) => ({ ...v, [f]: next }));
    if (serverErrors[f]) {
      setServerErrors((s) => {
        const rest = { ...s };
        delete rest[f];
        return rest;
      });
    }
  };
  const blur = (f) => () => setTouched((x) => ({ ...x, [f]: true }));

  const submit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const focusField = (name) => form.elements.namedItem(name)?.focus();
    if (status === 'sending') return;
    setSubmitted(true);
    setFailure(null);
    const first = FIELDS.find((f) => problems[f]);
    if (first) {
      focusField(first);
      return;
    }
    setStatus('sending');
    const body = { name: values.name.trim(), phone: values.phone.trim(), message: values.message.trim(), lang: i18n.language === 'en' ? 'en' : 'bn', website: values.website };
    if (values.email.trim()) body.email = values.email.trim();
    if (values.restaurantName.trim()) body.restaurantName = values.restaurantName.trim();
    try {
      await publicApi('/public/contact', { method: 'POST', body });
      setValues(EMPTY);
      setTouched({});
      setSubmitted(false);
      setStatus('sent');
    } catch (err) {
      setStatus('idle'); // the text stays; the person can send again
      const fields = fieldErrors(err);
      const bad = FIELDS.filter((f) => fields[f] !== undefined);
      if (bad.length) {
        setServerErrors(Object.fromEntries(bad.map((f) => [f, true])));
        setTimeout(() => focusField(bad[0]), 0); // after the fields are enabled again
      }
      setFailure({ text: errorMessage(t, err), keep: errorCode(err) === 'NETWORK' || errorCode(err) === 'RATE_LIMITED' });
    }
  };

  const f = (name, extra) => ({
    name,
    value: values[name],
    onChange: change(name),
    onBlur: blur(name),
    error: shown(name),
    size: 'lg',
    disabled: status === 'sending',
    ...extra,
  });
  const optional = (label) => `${label} ${t('marketing.contact.form.optional')}`;
  const over = values.message.length > MESSAGE_MAX;

  return (
    <Rise className={cx(SOFT_CARD, 'relative bg-surface elevate-lg md:p-10')}>
      <div>
        <Plate name="mango-lassi" className="-top-10 right-6 size-20" delay={0.4} tilt={8} />
        {status === 'sent' ? (
          <Sent onAgain={() => setStatus('idle')} />
        ) : (
          <form onSubmit={submit} noValidate className="space-y-5" aria-label={t('marketing.contact.form.title')}>
            <div>
              <h2 className="text-2xl font-bold leading-normal text-text">{t('marketing.contact.form.title')}</h2>
              <p className="mt-1 text-base text-text-2">{t('marketing.contact.form.lead')}</p>
              <p className="mt-1 text-sm text-text-2">{t('common.requiredLegend')}</p>
            </div>
            <Input label={t('marketing.contact.form.name')} required autoComplete="name" {...f('name')} />
            <Input label={t('marketing.contact.form.phone')} hint={t('marketing.contact.form.phoneHint')} required type="tel" inputMode="tel" autoComplete="tel" {...f('phone')} />
            <Input label={optional(t('marketing.contact.form.restaurantName'))} autoComplete="organization" {...f('restaurantName')} />
            <Input label={optional(t('marketing.contact.form.email'))} type="email" autoComplete="email" {...f('email')} />
            <div>
              <Textarea label={t('marketing.contact.form.message')} required rows={5} {...f('message', { size: undefined })} />
              <p className={cx('mt-1 text-right text-sm tabular-nums', over ? 'text-danger' : 'text-text-2')}>{t('marketing.contact.form.count', { count: values.message.length })}</p>
            </div>
            {/* The trap: off-screen, out of the tab order, hidden from assistive tech. People never fill it; bots do. */}
            <div aria-hidden="true" className="sr-only">
              <input type="text" name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={change('website')} />
            </div>
            {failure && (
              <m.div data-motion initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.base, ease: EASE }}>
                <Banner tone="danger">
                  <p>{failure.text}</p>
                  {failure.keep && <p className="text-text-2">{t('marketing.contact.form.keepText')}</p>}
                </Banner>
              </m.div>
            )}
            <Button type="submit" size="lg" className="w-full" loading={status === 'sending'}>
              {status === 'sending' ? t('common.loading') : t('marketing.contact.form.submit')}
            </Button>
            <p className="text-sm text-text-2">{t('marketing.contact.form.retention')}</p>
          </form>
        )}
      </div>
    </Rise>
  );
}
