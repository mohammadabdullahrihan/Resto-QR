import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, BadgeCheck, BellRing, ChefHat, ClipboardCheck, Languages, Layers, MessageCircle, Phone, QrCode, ReceiptText, ScrollText, ShieldCheck, Smartphone, Store, UserCheck, Wallet, WifiOff } from 'lucide-react';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import Area from '../../components/Area.jsx';
import { page } from '../../app/lazyPage.jsx';
import { buttonClass, Card, cx, ThemeToggle } from '../../components/ui/index.js';
import ProductPreview from './ProductPreview.jsx';

// The public page at "/" (docs/02 §4.0, PRD Epic H). Static copy, no data, no cookies, no third-party script.
// The only configuration is VITE_CONTACT_PHONE: digits with the country code. Unset or malformed: no contact buttons.
const PHONE = String(import.meta.env.VITE_CONTACT_PHONE ?? '').replace(/[\s+-]/g, '');
const CONTACT = /^\d{8,15}$/.test(PHONE) ? PHONE : null;

const STEPS = [
  ['s1', QrCode],
  ['s2', ClipboardCheck],
  ['s3', ChefHat],
  ['s4', ReceiptText],
];
const ROLES = [
  ['customer', Smartphone],
  ['waiter', UserCheck],
  ['kitchen', ChefHat],
  ['cashier', Wallet],
  ['owner', Store],
];
const FEATURES = [
  ['bangla', Languages],
  ['offline', WifiOff],
  ['verify', BadgeCheck],
  ['money', ReceiptText],
  ['refund', ShieldCheck],
  ['audit', ScrollText],
  ['separate', Layers],
  ['pwa', BellRing],
];

function Section({ id, tone, children }) {
  return (
    <section id={id} className={cx('scroll-mt-16 py-12 md:py-16', tone === 'alt' ? 'bg-surface-2' : 'bg-bg')}>
      <div className="mx-auto w-site px-4 md:px-6">{children}</div>
    </section>
  );
}

function Heading({ title, subtitle }) {
  return (
    <div className="mb-8 max-w-readable">
      <h2 className="text-2xl font-bold text-text">{title}</h2>
      {subtitle && <p className="mt-2 text-lg text-text-2">{subtitle}</p>}
    </div>
  );
}

function ContactButtons({ size = 'lg' }) {
  const { t } = useTranslation();
  if (!CONTACT) return null;
  return (
    <>
      <a href={`tel:+${CONTACT}`} className={buttonClass({ variant: 'primary', size })}>
        <Phone aria-hidden="true" className="size-5" />
        {t('marketing.cta.call')}
      </a>
      <a href={`https://wa.me/${CONTACT}`} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary', size })}>
        <MessageCircle aria-hidden="true" className="size-5" />
        {t('marketing.cta.whatsapp')}
      </a>
    </>
  );
}

function Home() {
  const { t } = useTranslation();
  useEffect(() => {
    const previous = document.title;
    document.title = t('marketing.docTitle');
    return () => {
      document.title = previous;
    };
  }, [t]);

  return (
    <div className="min-h-screen-dvh bg-bg text-text">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-toast focus:rounded-md focus:bg-surface focus:p-3 focus:text-primary">
        {t('marketing.skip')}
      </a>

      <header className="sticky top-0 z-header border-b border-border bg-surface">
        <div className="mx-auto flex w-site items-center gap-2 px-4 py-2 md:px-6">
          <Link to="/" className="mr-auto text-2xl font-bold text-primary">
            {t('app.name')}
          </Link>
          <nav aria-label={t('marketing.nav.how')} className="hidden items-center gap-1 md:flex">
            <a href="#how" className={buttonClass({ variant: 'ghost' })}>{t('marketing.nav.how')}</a>
            <a href="#roles" className={buttonClass({ variant: 'ghost' })}>{t('marketing.nav.roles')}</a>
            <a href="#features" className={buttonClass({ variant: 'ghost' })}>{t('marketing.nav.features')}</a>
            <a href="#pricing" className={buttonClass({ variant: 'ghost' })}>{t('marketing.nav.pricing')}</a>
          </nav>
          <ThemeToggle />
          <LanguageToggle />
          <Link to="/login" className={buttonClass({ variant: 'primary' })}>
            {t('marketing.nav.login')}
          </Link>
        </div>
      </header>

      <main id="main">
        <section className="bg-bg py-12 md:py-16">
          <div className="mx-auto w-site px-4 md:px-6">
            <div className="mb-10 max-w-readable">
              <p className="mb-4 w-fit rounded-full bg-surface-2 px-3 py-1 text-sm font-medium text-text">{t('marketing.hero.eyebrow')}</p>
              <h1 className="text-3xl font-bold text-text md:text-4xl">{t('marketing.hero.title')}</h1>
              <p className="mt-4 text-lg text-text-2">{t('marketing.hero.body')}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to="/login" className={buttonClass({ variant: 'primary', size: 'lg' })}>
                  {t('marketing.hero.login')}
                  <ArrowRight aria-hidden="true" className="size-5" />
                </Link>
                <a href="#how" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
                  {t('marketing.hero.how')}
                </a>
              </div>
              <p className="mt-4 text-base text-text-2">{t('marketing.hero.note')}</p>
            </div>
            <p className="sr-only">{t('marketing.preview.label')}</p>
            <ProductPreview />
          </div>
        </section>

        <Section id="how" tone="alt">
          <Heading title={t('marketing.how.title')} subtitle={t('marketing.how.subtitle')} />
          <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([key, Icon], i) => (
              <li key={key}>
                <Card className="h-full p-5">
                  <div className="mb-3 flex items-center gap-3">
                    <span className="inline-flex size-11 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-text" aria-hidden="true">
                      {i + 1}
                    </span>
                    <Icon aria-hidden="true" className="size-6 text-primary" />
                  </div>
                  <p className="sr-only">{t('marketing.how.stepLabel', { n: i + 1 })}</p>
                  <h3 className="text-xl font-bold text-text">{t(`marketing.how.${key}.title`)}</h3>
                  <p className="mt-2 text-base text-text-2">{t(`marketing.how.${key}.body`)}</p>
                </Card>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="roles">
          <Heading title={t('marketing.roles.title')} subtitle={t('marketing.roles.subtitle')} />
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {ROLES.map(([key, Icon]) => (
              <li key={key}>
                <Card className="h-full p-5">
                  <div className="mb-3 flex items-center gap-3">
                    <Icon aria-hidden="true" className="size-6 text-primary" />
                    <h3 className="text-xl font-bold text-text">{t(`marketing.roles.${key}.title`)}</h3>
                  </div>
                  <ul className="list-disc space-y-1 pl-5 text-base text-text-2">
                    {['p1', 'p2', 'p3'].map((p) => (
                      <li key={p}>{t(`marketing.roles.${key}.${p}`)}</li>
                    ))}
                  </ul>
                </Card>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="features" tone="alt">
          <Heading title={t('marketing.features.title')} />
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(([key, Icon]) => (
              <li key={key}>
                <Card className="h-full p-5">
                  <Icon aria-hidden="true" className="mb-3 size-6 text-primary" />
                  <h3 className="text-lg font-bold text-text">{t(`marketing.features.${key}.title`)}</h3>
                  <p className="mt-1 text-base text-text-2">{t(`marketing.features.${key}.body`)}</p>
                </Card>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="pricing">
          <div className="max-w-readable">
            <h2 className="text-2xl font-bold text-text">{t('marketing.pricing.title')}</h2>
            <p className="mt-2 text-lg text-text-2">{t('marketing.pricing.lead')}</p>
            <div className="mt-6 rounded-lg border border-border-strong bg-surface p-6">
              <p className="text-4xl font-bold text-text">{t('marketing.pricing.price')}</p>
              <p className="mt-1 text-base text-text-2">{t('marketing.pricing.per')}</p>
              <ul className="mt-5 space-y-2 text-lg text-text">
                {t('marketing.pricing.items', { returnObjects: true }).map((item) => (
                  <li key={item} className="flex gap-2">
                    <span aria-hidden="true" className="text-success">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-4 text-base text-text-2">{t('marketing.pricing.note')}</p>
          </div>
        </Section>

        <Section id="honest" tone="alt">
          <div className="max-w-readable rounded-lg border border-border-strong bg-surface p-6">
            <h2 className="text-2xl font-bold text-text">{t('marketing.honest.title')}</h2>
            <p className="mt-3 text-lg text-text">{t('marketing.honest.money')}</p>
            <p className="mt-3 text-lg text-text-2">{t('marketing.honest.accounts')}</p>
          </div>
        </Section>

        <Section id="contact">
          <div className="max-w-readable">
            <h2 className="text-2xl font-bold text-text">{t('marketing.cta.title')}</h2>
            <p className="mt-2 text-lg text-text-2">{t(CONTACT ? 'marketing.cta.body' : 'marketing.cta.noContact')}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ContactButtons />
              <Link to="/login" className={buttonClass({ variant: CONTACT ? 'ghost' : 'primary', size: 'lg' })}>
                {t('marketing.cta.login')}
              </Link>
            </div>
          </div>
        </Section>
      </main>

      <footer className="border-t border-border bg-surface py-6">
        <div className="mx-auto flex w-site flex-wrap items-center gap-x-6 gap-y-2 px-4 text-base text-text-2 md:px-6">
          <span className="font-bold text-text">{t('marketing.footer.rights')}</span>
          <span>{t('marketing.footer.tagline')}</span>
          <Link to="/login" className="ml-auto text-primary underline">
            {t('marketing.footer.login')}
          </Link>
        </div>
      </footer>
    </div>
  );
}

export default function HomePage() {
  // The strings live in the lazily loaded "marketing" area, so a customer's menu never carries them.
  return page(
    <Area name="marketing">
      <Home />
    </Area>,
  );
}
