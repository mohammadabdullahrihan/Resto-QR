import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  BadgeCheck,
  BellRing,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ClipboardCheck,
  Cloud,
  HandCoins,
  Languages,
  Layers,
  MessageCircle,
  Phone,
  QrCode,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  Smartphone,
  Store,
  Undo2,
  UserCheck,
  UserPlus,
  Wallet,
  WifiOff,
} from 'lucide-react';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import Area from '../../components/Area.jsx';
import { page } from '../../app/lazyPage.jsx';
import { Avatar, Badge, buttonClass, Card, cx, IconTile, StatusChip, ThemeToggle } from '../../components/ui/index.js';
import LogoMark from '../auth/Brand.jsx';
import ProductPreview from './ProductPreview.jsx';

// The public page at "/" (docs/02 §4.0, PRD Epic H). Static copy, no data, no cookies, no third-party script.
// The only configuration is VITE_CONTACT_PHONE: digits with the country code. Unset or malformed: no contact buttons.
// Only claims the product keeps today (PRD §7 Non-Goals are not marketed): no testimonials, no customer logos, no numbers
// other than the one price line the owner approved (D29), no stars.
const PHONE = String(import.meta.env.VITE_CONTACT_PHONE ?? '').replace(/[\s+-]/g, '');
const CONTACT = /^\d{8,15}$/.test(PHONE) ? PHONE : null;

const STEPS = [
  ['s1', QrCode],
  ['s2', ClipboardCheck],
  ['s3', ChefHat],
  ['s4', ReceiptText],
];
// span = columns of six on lg, so five roles fill two rows (3 + 2).
const ROLES = [
  ['customer', Smartphone, 'info', 'lg:col-span-2'],
  ['waiter', UserCheck, 'brand', 'lg:col-span-2'],
  ['kitchen', ChefHat, 'warning', 'lg:col-span-2'],
  ['cashier', Wallet, 'teal', 'lg:col-span-3'],
  ['owner', Store, 'violet', 'lg:col-span-3'],
];
const FAQ = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'];

function Section({ id, tone, className, children }) {
  return (
    <section id={id} className={cx('scroll-mt-16 py-16 md:py-20', tone === 'alt' && 'bg-surface/60', className)}>
      <div className="mx-auto w-site px-4 md:px-6">{children}</div>
    </section>
  );
}

function Heading({ title, subtitle, center = false, eyebrow }) {
  return (
    <div className={cx('mb-10 max-w-readable', center && 'mx-auto text-center')}>
      {eyebrow && <div className={cx('mb-3 flex', center && 'justify-center')}>{eyebrow}</div>}
      <h2 className="text-3xl font-bold leading-normal text-text">{title}</h2>
      {subtitle && <p className="mt-2 text-lg text-text-2">{subtitle}</p>}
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
    <header className="sticky top-0 z-header border-b border-border-soft bg-surface/90 backdrop-blur">
      <div className="mx-auto flex w-site items-center gap-2 px-4 py-2 md:px-6">
        <Link to="/" className="mr-auto flex items-center gap-3 rounded-lg text-xl font-bold text-text">
          <LogoMark />
          {t('app.name')}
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
    <section className="relative overflow-hidden bg-gradient-soft">
      {/* soft decorative light behind the headline; purely visual */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 size-96 rounded-full bg-brand-soft-2 opacity-70 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 -left-16 size-96 rounded-full bg-bg-glow opacity-70 blur-3xl" />
      <div className="relative mx-auto w-site px-4 pb-16 pt-10 md:px-6 md:pb-24 md:pt-14">
        <div className="mx-auto max-w-3xl text-center">
          <Badge tone="brand" icon={Store} className="mb-5 px-4 py-1 text-sm">
            {t('marketing.hero.eyebrow')}
          </Badge>
          <h1 className="text-4xl font-bold leading-normal text-text md:text-5xl">{t('marketing.hero.title')}</h1>
          <p className="mt-5 text-lg text-text-2 md:text-xl">{t('marketing.hero.body')}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/login" className={buttonClass({ variant: 'primary', size: 'lg' })}>
              {t('marketing.hero.login')}
              <ArrowRight aria-hidden="true" className="size-5" />
            </Link>
            <a href="#how" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
              {t('marketing.hero.how')}
            </a>
          </div>
          <ul className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-base text-text-2">
            {[t('marketing.hero.note'), t('marketing.hero.noCommission'), t('marketing.features.bangla.title')].map((item) => (
              <li key={item} className="flex items-center gap-2">
                <CheckCircle2 aria-hidden="true" className="size-5 shrink-0 text-success" />
                {item.replace(/[.।]$/, '')}
              </li>
            ))}
          </ul>
        </div>
        <p className="sr-only">{t('marketing.preview.label')}</p>
        <div className="mt-14">
          <ProductPreview />
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const { t } = useTranslation();
  return (
    <Section id="how">
      <Heading title={t('marketing.how.title')} subtitle={t('marketing.how.subtitle')} />
      <ol className="relative grid gap-4 md:grid-cols-2 lg:grid-cols-4 lg:before:absolute lg:before:inset-x-16 lg:before:top-12 lg:before:border-t-2 lg:before:border-dashed lg:before:border-brand-edge">
        {STEPS.map(([key, Icon], i) => (
          <li key={key} className="relative">
            <Card variant="raised" padding="lg" className="h-full">
              <div className="mb-4 flex items-center justify-between">
                <IconTile icon={Icon} size="lg" solid />
                <Badge tone="brand">{t('marketing.how.stepLabel', { n: i + 1 })}</Badge>
              </div>
              <h3 className="type-heading text-text">{t(`marketing.how.${key}.title`)}</h3>
              <p className="mt-2 text-base text-text-2">{t(`marketing.how.${key}.body`)}</p>
            </Card>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Roles() {
  const { t } = useTranslation();
  return (
    <Section id="roles" tone="alt">
      <Heading title={t('marketing.roles.title')} subtitle={t('marketing.roles.subtitle')} />
      <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
        {ROLES.map(([key, Icon, tone, span]) => (
          <li key={key} className={span}>
            <Card padding="lg" className="h-full">
              <div className="mb-4 flex items-center gap-3">
                <IconTile icon={Icon} tone={tone} size="lg" />
                <h3 className="type-heading text-text">{t(`marketing.roles.${key}.title`)}</h3>
              </div>
              <ul className="space-y-2 text-base text-text-2">
                {['p1', 'p2', 'p3'].map((p) => (
                  <li key={p} className="flex gap-2">
                    <Check aria-hidden="true" className="mt-1 size-5 shrink-0 text-success" />
                    <span>{t(`marketing.roles.${key}.${p}`)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** A bento tile: icon, title, body, and an optional little picture under them. */
function Tile({ icon, tone = 'brand', title, body, className, children }) {
  return (
    <li className={className}>
      <Card variant="raised" padding="lg" className="flex h-full flex-col gap-3">
        <IconTile icon={icon} tone={tone} size="lg" />
        <h3 className="type-heading text-text">{title}</h3>
        <p className="text-base text-text-2">{body}</p>
        {children && (
          <div aria-hidden="true" className="mt-auto pt-3">
            {children}
          </div>
        )}
      </Card>
    </li>
  );
}

function Features() {
  const { t } = useTranslation();
  const f = (key) => ({ title: t(`marketing.features.${key}.title`), body: t(`marketing.features.${key}.body`) });
  return (
    <Section id="features">
      <Heading title={t('marketing.features.title')} subtitle={t('marketing.features.subtitle')} />
      <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Tile icon={BadgeCheck} tone="success" className="lg:col-span-2" {...f('verify')}>
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-3">
            <Badge tone="info" icon={Smartphone}>
              {t('roles.waiter')}
            </Badge>
            <ArrowRight className="size-4 text-text-3" />
            <StatusChip status="confirmed" />
            <ArrowRight className="size-4 text-text-3" />
            <Badge tone="warning" icon={ChefHat}>
              {t('marketing.roles.kitchen.title')}
            </Badge>
          </div>
        </Tile>
        <Tile icon={WifiOff} tone="warning" className="lg:col-span-2" {...f('offline')}>
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-3">
            <Badge tone="warning" icon={WifiOff}>
              {t('offline.offline')}
            </Badge>
            <span className="text-sm text-text-2">{t('offline.pending', { count: 3 })}</span>
          </div>
        </Tile>
        <Tile icon={Undo2} tone="danger" {...f('refund')}>
          <div className="flex items-center gap-2 rounded-xl bg-surface-2 p-3">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="size-3 rounded-full bg-text-2" />
            ))}
            <ShieldCheck className="ml-auto size-5 text-success" />
          </div>
        </Tile>
        <Tile icon={ScrollText} tone="violet" {...f('audit')}>
          <div className="space-y-2 rounded-xl bg-surface-2 p-3">
            <p className="flex items-center gap-2 text-sm text-text">
              <Avatar name={t('roles.manager')} size="sm" />
              <Badge tone="brand">{t('marketing.features.audit.demo1')}</Badge>
            </p>
            <p className="flex items-center gap-2 text-sm text-text">
              <Avatar name={t('roles.owner')} size="sm" />
              <Badge tone="warning">{t('marketing.features.audit.demo2')}</Badge>
            </p>
          </div>
        </Tile>
        <Tile icon={Layers} tone="info" {...f('separate')} />
        <Tile icon={Languages} tone="brand" {...f('bangla')} />
        <Tile icon={HandCoins} tone="success" className="md:col-span-2 lg:col-span-2" {...f('money')} />
        <Tile icon={BellRing} tone="teal" className="md:col-span-2 lg:col-span-2" {...f('pwa')} />
      </ul>
    </Section>
  );
}

function Pricing() {
  const { t } = useTranslation();
  return (
    <Section id="pricing" tone="alt">
      <Heading title={t('marketing.pricing.title')} subtitle={t('marketing.pricing.lead')} />
      <Card variant="raised" padding="none" className="overflow-hidden md:grid md:grid-cols-5">
        <div className="flex flex-col justify-center bg-gradient-brand p-8 text-primary-text md:col-span-2 md:p-10">
          <p className="text-5xl font-bold leading-normal">{t('marketing.pricing.price')}</p>
          <p className="mt-1 text-lg">{t('marketing.pricing.per')}</p>
        </div>
        <div className="p-8 md:col-span-3 md:p-10">
          <ul className="space-y-3 text-lg text-text">
            {t('marketing.pricing.items', { returnObjects: true }).map((item) => (
              <li key={item} className="flex gap-3">
                <CheckCircle2 aria-hidden="true" className="mt-1 size-6 shrink-0 text-success" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6 border-t border-border-soft pt-4 text-base text-text-2">{t('marketing.pricing.note')}</p>
        </div>
      </Card>
    </Section>
  );
}

function Honest() {
  const { t } = useTranslation();
  const notes = [
    ['money', Wallet, 'success'],
    ['cloud', Cloud, 'info'],
    ['payments', HandCoins, 'warning'],
    ['accounts', UserPlus, 'brand'],
  ];
  return (
    <Section id="honest">
      <Card variant="tinted" padding="lg" className="md:p-10">
        <div className="mb-8 flex items-center gap-3">
          <IconTile icon={ShieldCheck} size="lg" solid />
          <h2 className="text-3xl font-bold leading-normal text-text">{t('marketing.honest.title')}</h2>
        </div>
        <ul className="grid gap-4 md:grid-cols-2">
          {notes.map(([key, Icon, tone]) => (
            <li key={key} className="flex gap-3 rounded-2xl bg-surface p-4 shadow-sm">
              <IconTile icon={Icon} tone={tone} />
              <p className="text-base text-text">{t(`marketing.honest.${key}`)}</p>
            </li>
          ))}
        </ul>
      </Card>
    </Section>
  );
}

function Faq() {
  const { t } = useTranslation();
  return (
    <Section id="faq" tone="alt">
      <Heading title={t('marketing.faq.title')} subtitle={t('marketing.faq.subtitle')} />
      <div className="max-w-3xl space-y-3">
        {FAQ.map((q) => (
          <details key={q} className="group surface-card">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-3 type-subheading text-text">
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

function ClosingCta() {
  const { t } = useTranslation();
  return (
    <Section id="contact">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-brand p-8 text-center text-primary-text shadow-glow md:p-14">
        <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-8 size-64 rounded-full bg-primary-text/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-12 -left-12 size-64 rounded-full bg-primary-text/10" />
        <div className="relative mx-auto max-w-2xl">
          <h2 className="text-3xl font-bold leading-normal md:text-4xl">{t('marketing.cta.title')}</h2>
          <p className="mt-3 text-lg">{t(CONTACT ? 'marketing.cta.body' : 'marketing.cta.noContact')}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ContactButtons variant="secondary" />
            <Link to="/login" className={buttonClass({ variant: CONTACT ? 'soft' : 'secondary', size: 'lg' })}>
              {t('marketing.cta.login')}
            </Link>
          </div>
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
    <footer className="border-t border-border-soft bg-surface">
      <div className="mx-auto grid w-site gap-8 px-4 py-10 md:grid-cols-3 md:px-6">
        <div className="space-y-3">
          <p className="flex items-center gap-3 text-xl font-bold text-text">
            <LogoMark />
            {t('app.name')}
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
          <Link to="/login" className={buttonClass({ variant: 'soft' })}>
            {t('marketing.footer.login')}
          </Link>
        </div>
      </div>
      <div className="border-t border-border-soft py-4 text-center text-sm text-text-2">{t('marketing.footer.rights')}</div>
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

  // No bg-bg on the root: the body's warm glow shows through the sections that do not paint their own background.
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
