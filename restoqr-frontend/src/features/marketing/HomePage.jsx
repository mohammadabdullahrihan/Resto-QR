import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Check, ChevronDown, MessageCircle, Phone } from 'lucide-react';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import Area from '../../components/Area.jsx';
import { page } from '../../app/lazyPage.jsx';
import { Avatar, Badge, buttonClass, cx, StatusChip, ThemeToggle } from '../../components/ui/index.js';
import { BrandLogo } from '../../components/BrandLogo.jsx';
import ProductPreview, { OrderTrail } from './ProductPreview.jsx';

// The public page at "/" (docs/02 §4.0, PRD Epic H). Static copy, no data, no cookies, no third-party script.
// The only configuration is VITE_CONTACT_PHONE: digits with the country code. Unset or malformed: no contact buttons.
// Only claims the product keeps today (PRD §7 Non-Goals are not marketed): no testimonials, no customer logos, no numbers
// other than the one price line the owner approved (D29), no stars.
//
// Composition: every section is laid out differently (house rules of the design skill): no icon-topped cards, no rows of
// identical cards, no step pills, no gradients, no resting shadows. Section changes are a step in background tone.
const PHONE = String(import.meta.env.VITE_CONTACT_PHONE ?? '').replace(/[\s+-]/g, '');
const CONTACT = /^\d{8,15}$/.test(PHONE) ? PHONE : null;

const STEPS = ['s1', 's2', 's3', 's4'];
// span = columns of six on lg, so five roles fill two rows (3 + 2).
const ROLES = [
  ['customer', 'lg:col-span-2'],
  ['waiter', 'lg:col-span-2'],
  ['kitchen', 'lg:col-span-2'],
  ['cashier', 'lg:col-span-3'],
  ['owner', 'lg:col-span-3'],
];
const FAQ = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'];
const FEATURES_PLAIN = ['offline', 'refund', 'audit', 'separate', 'bangla', 'money', 'pwa'];

// tone: none = the page ground, alt = a white band, soft = a brand-tint band. Two sections never share a tone in a row.
const TONES = { alt: 'bg-surface', soft: 'bg-brand-soft' };
function Section({ id, tone, className, children }) {
  return (
    <section id={id} className={cx('scroll-mt-16 py-16', tone && TONES[tone], className)}>
      <div className="mx-auto w-site px-4 md:px-6 md:py-6">{children}</div>
    </section>
  );
}

function Heading({ title, subtitle, className }) {
  return (
    <div className={cx('w-readable', className)}>
      <h2 className="text-3xl font-bold leading-normal text-text">{title}</h2>
      {subtitle && <p className="mt-3 text-lg text-text-2">{subtitle}</p>}
    </div>
  );
}

function ContactButtons({ size = 'lg', variant = 'primary' }) {
  const { t } = useTranslation();
  if (!CONTACT) return null;
  return (
    <>
      <a href={`tel:+${CONTACT}`} className={buttonClass({ variant, size })}>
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

function Header() {
  const { t } = useTranslation();
  const nav = [
    ['#how', 'how'],
    ['#roles', 'roles'],
    ['#features', 'features'],
    ['#pricing', 'pricing'],
    ['#faq', 'faq'],
  ];
  return (
    <header className="sticky top-0 z-header bg-bg">
      <div className="mx-auto flex w-site items-center gap-2 px-4 py-2 md:px-6">
        <Link to="/" className="mr-auto flex items-center rounded-lg" aria-label={t('app.name')}>
          <BrandLogo size="md" />
        </Link>
        <nav aria-label={t('marketing.nav.how')} className="hidden items-center gap-1 lg:flex">
          {nav.map(([href, key]) => (
            <a key={key} href={href} className={buttonClass({ variant: 'ghost' })}>
              {t(`marketing.nav.${key}`)}
            </a>
          ))}
        </nav>
        <ThemeToggle />
        <LanguageToggle />
        <Link to="/login" className={buttonClass({ variant: 'primary' })}>
          {t('marketing.nav.login')}
        </Link>
      </div>
    </header>
  );
}

function Hero() {
  const { t } = useTranslation();
  return (
    <section className="pb-16 pt-16">
      <div className="mx-auto w-site px-4 md:px-6 md:py-6">
        <h1 className="text-4xl font-bold leading-normal text-text md:text-5xl">{t('marketing.hero.title')}</h1>
        <div className="mt-10 grid gap-8 lg:grid-cols-12">
          <p className="text-lg text-text-2 lg:col-span-7">{t('marketing.hero.body')}</p>
          <div className="space-y-5 lg:col-span-5 lg:col-start-9">
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/login" className={buttonClass({ variant: 'primary', size: 'lg' })}>
                {t('marketing.hero.login')}
                <ArrowRight aria-hidden="true" className="size-5" />
              </Link>
              <a href="#how" className={buttonClass({ variant: 'ghost', size: 'lg' })}>
                {t('marketing.hero.how')}
              </a>
            </div>
            <ul className="space-y-1 text-base text-text-2">
              {[t('marketing.hero.note'), t('marketing.hero.noCommission'), t('marketing.features.bangla.title')].map((item) => (
                <li key={item}>{item.replace(/[.।]$/, '')}</li>
              ))}
            </ul>
          </div>
        </div>
        <p className="sr-only">{t('marketing.preview.label')}</p>
        <div className="mt-16 rounded-3xl bg-surface-2 p-4 md:p-10">
          <ProductPreview />
        </div>
      </div>
    </section>
  );
}

/** Four steps as a plain ordered list (the order is the list), and the one order they carry, drawn with the app's own pieces. */
function HowItWorks() {
  const { t } = useTranslation();
  return (
    <Section id="how">
      <div className="grid gap-12 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Heading title={t('marketing.how.title')} subtitle={t('marketing.how.subtitle')} />
          <ol className="mt-12 space-y-12">
            {STEPS.map((key) => (
              <li key={key}>
                <h3 className="text-3xl font-bold leading-normal text-text">{t(`marketing.how.${key}.title`)}</h3>
                <p className="mt-2 w-readable text-lg text-text-2">{t(`marketing.how.${key}.body`)}</p>
              </li>
            ))}
          </ol>
        </div>
        <div aria-hidden="true" className="lg:col-span-5">
          <div className="rounded-3xl bg-surface-2 p-4 md:p-8 lg:sticky lg:top-sidebar">
            <OrderTrail />
          </div>
        </div>
      </div>
    </Section>
  );
}

/** Five roles as plain columns of text: names and three lines each, on a white band. */
function Roles() {
  const { t } = useTranslation();
  return (
    <Section id="roles" tone="alt">
      <Heading title={t('marketing.roles.title')} subtitle={t('marketing.roles.subtitle')} />
      <ul className="mt-16 grid gap-x-12 gap-y-12 md:grid-cols-2 lg:grid-cols-6">
        {ROLES.map(([key, span]) => (
          <li key={key} className={span}>
            <h3 className="text-lg font-bold text-text">{t(`marketing.roles.${key}.title`)}</h3>
            <ul className="mt-3 space-y-2 text-base text-text-2">
              {['p1', 'p2', 'p3'].map((p) => (
                <li key={p}>{t(`marketing.roles.${key}.${p}`)}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Feature({ k, children }) {
  const { t } = useTranslation();
  return (
    <li className="mb-12 break-inside-avoid">
      <h3 className="text-lg font-bold text-text">{t(`marketing.features.${k}.title`)}</h3>
      <p className="mt-2 text-base text-text-2">{t(`marketing.features.${k}.body`)}</p>
      {children && (
        <div aria-hidden="true" className="mt-4">
          {children}
        </div>
      )}
    </li>
  );
}

/** One feature given the room (the check that stands between the guest and the kitchen), the rest as a plain two-column list. */
function Features() {
  const { t } = useTranslation();
  const pieces = {
    offline: (
      <div data-ui className="flex flex-wrap items-center gap-2 rounded-xl bg-surface p-3">
        <Badge tone="warning">{t('offline.offline')}</Badge>
        <span className="text-sm text-text-2">{t('offline.pending', { count: 3 })}</span>
      </div>
    ),
    audit: (
      <div data-ui className="space-y-2 rounded-xl bg-surface p-3">
        <p className="flex items-center gap-2 text-sm text-text">
          <Avatar name={t('roles.manager')} size="sm" />
          <Badge tone="brand">{t('marketing.features.audit.demo1')}</Badge>
        </p>
        <p className="flex items-center gap-2 text-sm text-text">
          <Avatar name={t('roles.owner')} size="sm" />
          <Badge tone="warning">{t('marketing.features.audit.demo2')}</Badge>
        </p>
      </div>
    ),
  };
  return (
    <Section id="features">
      <Heading title={t('marketing.features.title')} subtitle={t('marketing.features.subtitle')} />
      <div className="mt-16 grid items-center gap-8 rounded-3xl bg-surface p-6 md:p-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <h3 className="text-3xl font-bold leading-normal text-text">{t('marketing.features.verify.title')}</h3>
          <p className="mt-3 text-lg text-text-2">{t('marketing.features.verify.body')}</p>
        </div>
        <div aria-hidden="true" data-ui className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface-2 p-5">
          <Badge tone="info">{t('roles.waiter')}</Badge>
          <ArrowRight className="size-4 text-text-3" />
          <StatusChip status="confirmed" />
          <ArrowRight className="size-4 text-text-3" />
          <Badge tone="warning">{t('marketing.roles.kitchen.title')}</Badge>
        </div>
      </div>
      <ul className="mt-16 gap-x-16 md:columns-2">
        {FEATURES_PLAIN.map((k) => (
          <Feature key={k} k={k}>
            {pieces[k]}
          </Feature>
        ))}
      </ul>
    </Section>
  );
}

/** The price is the picture: the figure on the left, what it includes on the right, on a white band. */
function Pricing() {
  const { t } = useTranslation();
  return (
    <Section id="pricing" tone="alt">
      <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-5">
          <h2 className="text-lg font-bold text-text">{t('marketing.pricing.title')}</h2>
          <p className="mt-3 text-5xl font-bold leading-normal text-text">{t('marketing.pricing.price')}</p>
          <p className="text-lg text-text-2">{t('marketing.pricing.per')}</p>
          <p className="mt-6 text-base text-text-2">{t('marketing.pricing.lead')}</p>
        </div>
        <div className="lg:col-span-6 lg:col-start-7">
          <ul className="space-y-4 text-lg text-text">
            {t('marketing.pricing.items', { returnObjects: true }).map((item) => (
              <li key={item} className="flex gap-3">
                <Check aria-hidden="true" className="mt-1 size-6 shrink-0 text-success" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-base text-text-2">{t('marketing.pricing.note')}</p>
        </div>
      </div>
    </Section>
  );
}

/** What the product does not do, said plainly: four short paragraphs on a brand-tint band. */
function Honest() {
  const { t } = useTranslation();
  return (
    <Section id="honest" tone="soft">
      <h2 className="text-3xl font-bold leading-normal text-text">{t('marketing.honest.title')}</h2>
      <div className="mt-12 grid gap-x-16 gap-y-8 md:grid-cols-2">
        {['money', 'payments', 'cloud', 'accounts'].map((key) => (
          <p key={key} className="text-lg text-text">
            {t(`marketing.honest.${key}`)}
          </p>
        ))}
      </div>
    </Section>
  );
}

function Faq() {
  const { t } = useTranslation();
  return (
    <Section id="faq">
      <Heading title={t('marketing.faq.title')} subtitle={t('marketing.faq.subtitle')} />
      <div className="mt-12 grid items-start gap-3 lg:grid-cols-2 lg:gap-x-6">
        {FAQ.map((q) => (
          <details key={q} className="group rounded-2xl bg-surface">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-3 text-lg font-medium text-text">
              {t(`marketing.faq.${q}.q`)}
              <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-text-2 motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            <p className="px-5 pb-5 text-base text-text-2">{t(`marketing.faq.${q}.a`)}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}

/** The one field of colour on the page. */
function ClosingCta() {
  const { t } = useTranslation();
  return (
    <Section id="contact">
      <div className="grid gap-8 rounded-3xl bg-primary p-8 text-primary-text md:p-14 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-7">
          <h2 className="text-3xl font-bold leading-normal">{t('marketing.cta.title')}</h2>
          <p className="mt-3 text-lg">{t(CONTACT ? 'marketing.cta.body' : 'marketing.cta.noContact')}</p>
        </div>
        <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
          <ContactButtons variant="secondary" />
          <Link to="/login" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
            {t('marketing.cta.login')}
          </Link>
        </div>
      </div>
    </Section>
  );
}

function Footer() {
  const { t } = useTranslation();
  const links = [
    ['#how', 'how'],
    ['#roles', 'roles'],
    ['#features', 'features'],
    ['#pricing', 'pricing'],
    ['#faq', 'faq'],
  ];
  return (
    <footer className="bg-surface">
      <div className="mx-auto grid w-site gap-8 px-4 py-12 md:grid-cols-3 md:px-6">
        <div className="space-y-3">
          <p>
            <BrandLogo size="lg" />
          </p>
          <p className="text-base text-text-2">{t('marketing.footer.tagline')}</p>
        </div>
        <nav aria-label={t('marketing.footer.product')}>
          <p className="mb-2 font-bold text-text">{t('marketing.footer.product')}</p>
          <ul className="space-y-1">
            {links.map(([href, key]) => (
              <li key={key}>
                <a href={href} className="inline-flex min-h-11 items-center text-base text-text-2 underline-offset-4 hover:text-text hover:underline">
                  {t(`marketing.nav.${key}`)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="mb-2 font-bold text-text">{t('marketing.footer.account')}</p>
          <Link to="/login" className={buttonClass({ variant: 'secondary' })}>
            {t('marketing.footer.login')}
          </Link>
        </div>
      </div>
      <div className="pb-8 text-center text-sm text-text-2">{t('marketing.footer.rights')}</div>
    </footer>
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
    <div className="min-h-screen-dvh text-text">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-toast focus:rounded-md focus:bg-surface focus:p-3 focus:text-primary">
        {t('marketing.skip')}
      </a>
      <Header />
      <main id="main">
        <Hero />
        <HowItWorks />
        <Roles />
        <Features />
        <Pricing />
        <Honest />
        <Faq />
        <ClosingCta />
      </main>
      <Footer />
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
