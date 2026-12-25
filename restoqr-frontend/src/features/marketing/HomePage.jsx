import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Check, MessageCircle, Phone } from 'lucide-react';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import Area from '../../components/Area.jsx';
import { page } from '../../app/lazyPage.jsx';
import { Avatar, Badge, buttonClass, cx, PriceTag, StatusChip, ThemeToggle } from '../../components/ui/index.js';
import { BrandLogo, BrandMark } from '../../components/BrandLogo.jsx';
import { BillFragment, StageTicket } from './ProductPreview.jsx';
import HeroPhones from './HeroPhones.jsx';
import { MotionRoot } from '../../components/motion/index.js';

// The public page at "/" (docs/02 §4.0, PRD Epic H). Static copy, no data, no cookies, no third-party script.
// The only configuration is VITE_CONTACT_PHONE: digits with the country code. Unset or malformed: no contact buttons.
// Only claims the product keeps today (PRD §7 Non-Goals are not marketed): no testimonials, no customer logos, no numbers
// other than the one price line the owner approved (D29), no stars.
//
// Composition: every section is laid out differently (house rules of the design skill): a hero of three soft product cards with
// real dish photos breaking out of them (HeroPhones, Framer Motion; no 3D), a pinned walk-through, plain
// reading lists, feature rows with a true-size fragment, two columns of running text. No icon-topped cards, no step pills, no
// gradients. Section changes are a step in background tone. Motion is the hero cards (rise, hover lift, drifting photos), a stage
// that follows the scroll, and a one-time rise of each section's heading, text and picture (data-rv); all of it stops under reduced motion.

const PHONE = String(import.meta.env.VITE_CONTACT_PHONE ?? '').replace(/[\s+-]/g, '');
const CONTACT = /^\d{8,15}$/.test(PHONE) ? PHONE : null;

const STEPS = ['s1', 's2', 's3', 's4'];
const ROLES = ['customer', 'waiter', 'kitchen', 'cashier', 'owner'];
const FAQ = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'];
// Features after the opening one: [key, mirrored]. Alternating sides, different widths, no two rows the same shape.
const FEATURE_ROWS = [
  ['offline', false],
  ['money', true],
  ['refund', false],
  ['audit', true],
  ['separate', false],
  ['bangla', true],
  ['pwa', false],
];

// data-rv="n": rises and fades in once as it scrolls into view, n x 80 ms after the first of its group (useReveal).
const rv = (n) => ({ 'data-rv': n });

/** Marks the [data-rv] elements under `ref` hidden, then reveals each one when it is first seen. Not under reduced motion or without IntersectionObserver. */
function useReveal(ref) {
  useEffect(() => {
    const root = ref.current;
    if (!root || typeof IntersectionObserver === 'undefined') return undefined;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.setAttribute('data-rv-state', 'in');
          io.unobserve(e.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.05 },
    );
    for (const el of root.querySelectorAll('[data-rv]')) {
      el.setAttribute('data-rv-state', 'wait');
      io.observe(el);
    }
    return () => io.disconnect();
  }, [ref]);
}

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
      <h2 {...rv(0)} className="text-3xl font-bold leading-normal text-text">
        {title}
      </h2>
      {subtitle && (
        <p {...rv(1)} className="mt-3 text-lg text-text-2">
          {subtitle}
        </p>
      )}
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

/**
 * One dominant object: the headline and the one action on the left, three product cards on the right (the guest's menu, the kitchen
 * ticket, the bill). On a phone the order is headline, picture, text, action, so the picture is on the first screen.
 */
function Hero() {
  const { t } = useTranslation();
  return (
    <section className="pb-16 pt-6 md:pt-10">
      <div className="mx-auto grid w-site items-center gap-8 px-4 md:px-6 lg:grid-cols-12 lg:gap-6">
        <div className="max-lg:contents lg:col-span-5">
          <h1 {...rv(0)} className="text-3xl font-bold leading-normal text-text max-lg:order-1 md:text-4xl">
            {t('marketing.hero.title')}
          </h1>
          <p {...rv(1)} className="text-lg text-text-2 max-lg:order-4 lg:mt-6">
            {t('marketing.hero.body')}
          </p>
          <div {...rv(2)} className="max-lg:order-2 lg:mt-8">
            <Link to="/login" className={buttonClass({ variant: 'primary', size: 'lg' })}>
              {t('marketing.hero.login')}
              <ArrowRight aria-hidden="true" className="size-5" />
            </Link>
            <p className="mt-5 text-base text-text-2">
              {[t('marketing.hero.note'), t('marketing.hero.noCommission'), t('marketing.features.bangla.title')].map((item) => item.replace(/[.।]$/, '')).join(' · ')}
            </p>
          </div>
        </div>
        <div {...rv(3)} className="max-lg:order-3 lg:col-span-7">
          <p className="sr-only">{t('marketing.preview.label')}</p>
          <div className="rounded-3xl bg-brand-soft px-4 pb-2 md:px-6">
            <HeroPhones />
          </div>
          <p className="mt-4 text-base text-text-2">{t('marketing.preview.caption')}</p>
        </div>
      </div>
    </section>
  );
}

/**
 * Four stages, one order. The stage titles are real buttons (a list that expands the chosen one) and the ticket on the right is the
 * app's own order card in that stage's status. Where there is room the section is pinned while the page scrolls and the scroll
 * position picks the stage; picking by hand works everywhere.
 */
function HowItWorks() {
  const { t } = useTranslation();
  const [stage, setStage] = useState(0);
  const track = useRef(null);
  const pin = useRef(null);

  useEffect(() => {
    const trackEl = track.current;
    const pinEl = pin.current;
    if (!trackEl || !pinEl) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      if (getComputedStyle(pinEl).position !== 'sticky') return;
      const r = trackEl.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      if (total <= 0) return;
      const p = Math.min(Math.max(-r.top / total, 0), 0.999);
      setStage(Math.floor(p * STEPS.length));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section id="how" ref={track} className="s3-track scroll-mt-16">
      <div ref={pin} className="s3-pin py-16">
        <div className="mx-auto w-site px-4 md:px-6">
          <Heading title={t('marketing.how.title')} subtitle={t('marketing.how.subtitle')} />
          <div className="mt-10 grid gap-8 lg:mt-12 lg:grid-cols-12 lg:items-center lg:gap-12">
            <ol aria-label={t('marketing.how.pick')} {...rv(1)} className="lg:col-span-6">
              {STEPS.map((key, i) => {
                const on = stage === i;
                return (
                  <li key={key}>
                    <h3>
                      <button
                        type="button"
                        aria-expanded={on}
                        aria-controls={`how-${key}`}
                        onClick={() => setStage(i)}
                        className={cx('min-h-12 w-full rounded-xl py-1 text-left text-3xl font-bold leading-normal transition-ui', on ? 'text-text' : 'text-text-3 hover:text-text')}
                      >
                        {t(`marketing.how.${key}.title`)}
                      </button>
                    </h3>
                    <div id={`how-${key}`} className="s3-collapse" data-open={on} inert={!on}>
                      <div>
                        <p className="w-readable pb-4 pt-1 text-lg text-text-2">{t(`marketing.how.${key}.body`)}</p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div aria-hidden="true" {...rv(2)} className="max-lg:order-first lg:col-span-6">
              <div className="rounded-3xl bg-surface-2 p-4 md:p-8">
                <StageTicket stage={stage} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Five roles as a reading list: the heading stays beside it, each role a name and its three lines. On a white band. */
function Roles() {
  const { t } = useTranslation();
  return (
    <Section id="roles" tone="alt">
      <div className="grid gap-12 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-sidebar">
            <Heading title={t('marketing.roles.title')} subtitle={t('marketing.roles.subtitle')} />
          </div>
        </div>
        <ul className="space-y-12 lg:col-span-7 lg:col-start-6">
          {ROLES.map((key) => (
            <li key={key} {...rv(0)} className="grid gap-3 sm:grid-cols-3 sm:gap-8">
              <h3 className="text-lg font-bold text-text">{t(`marketing.roles.${key}.title`)}</h3>
              <ul className="space-y-2 text-base text-text-2 sm:col-span-2">
                {['p1', 'p2', 'p3'].map((p) => (
                  <li key={p}>{t(`marketing.roles.${key}.${p}`)}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

/** A true-size piece of the interface beside each feature: what the sentence next to it is about. Decorative (the text says it). */
function Fragment({ k }) {
  const { t } = useTranslation();
  const box = 'rounded-2xl bg-surface p-4';
  switch (k) {
    case 'offline':
      return (
        <div data-ui className={cx(box, 'flex flex-wrap items-center gap-2')}>
          <Badge tone="warning">{t('offline.offline')}</Badge>
          <span className="text-sm text-text-2">{t('offline.pending', { count: 3 })}</span>
        </div>
      );
    case 'money':
      return <BillFragment compact className="rounded-2xl p-4" />;
    case 'refund':
      return (
        <div data-ui className={cx(box, 'space-y-3')}>
          <p className="flex items-center gap-2 text-sm text-text">
            <Avatar name={t('roles.cashier')} size="sm" />
            <Badge tone="warning">{t('marketing.features.refund.demoAsk')}</Badge>
          </p>
          <p className="flex items-center gap-3 text-sm text-text">
            <Avatar name={t('roles.manager')} size="sm" />
            <span>{t('marketing.features.refund.demoPin')}</span>
            <span className="flex gap-1">
              {[0, 1, 2, 3].map((n) => (
                <span key={n} className="size-3 rounded-full bg-text" />
              ))}
            </span>
          </p>
        </div>
      );
    case 'audit':
      return (
        <div data-ui className={cx(box, 'space-y-2')}>
          <p className="flex items-center gap-2 text-sm text-text">
            <Avatar name={t('roles.manager')} size="sm" />
            <Badge tone="brand">{t('marketing.features.audit.demo1')}</Badge>
          </p>
          <p className="flex items-center gap-2 text-sm text-text">
            <Avatar name={t('roles.owner')} size="sm" />
            <Badge tone="warning">{t('marketing.features.audit.demo2')}</Badge>
          </p>
        </div>
      );
    case 'separate':
      return (
        <div data-ui className={cx(box, 'space-y-3')}>
          {['demoA', 'demoB'].map((d, i) => (
            <p key={d} className="flex flex-wrap items-center gap-2 text-sm text-text-2">
              <Badge tone={i === 0 ? 'brand' : 'neutral'}>{t(`marketing.features.separate.${d}`)}</Badge>
              {t('marketing.features.separate.demoRows')}
            </p>
          ))}
        </div>
      );
    case 'bangla':
      return (
        <div data-ui className={cx(box, 'space-y-3')}>
          <p className="flex gap-2">
            <span className="flex h-11 min-w-20 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-primary-text">{t('marketing.features.bangla.demoBn')}</span>
            <span className="flex h-11 min-w-20 items-center justify-center rounded-full bg-surface-2 px-4 text-sm text-text">{t('marketing.features.bangla.demoEn')}</span>
          </p>
          <p className="flex items-center justify-between gap-3 text-base text-text">
            {t('marketing.preview.dish1')}
            <PriceTag paisa={35000} size="sm" />
          </p>
        </div>
      );
    case 'pwa':
      return (
        <div data-ui className={cx(box, 'flex items-center gap-3')}>
          <BrandMark size="md" />
          <span className="flex-1 text-sm text-text">{t('marketing.features.pwa.demo')}</span>
          <span className="flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-text">{t('marketing.features.pwa.demoAction')}</span>
        </div>
      );
    default:
      return null;
  }
}

/** The check that stands between the guest and the kitchen gets a field of its own, then seven shorter modules, each beside its fragment. */
function Features() {
  const { t } = useTranslation();
  return (
    <Section id="features">
      <Heading title={t('marketing.features.title')} subtitle={t('marketing.features.subtitle')} />
      <div {...rv(0)} className="mt-16 grid items-center gap-8 rounded-3xl bg-surface p-6 md:p-12 lg:grid-cols-2 lg:gap-16">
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
      <ul className="mt-24 space-y-16 lg:space-y-24">
        {FEATURE_ROWS.map(([k, mirrored]) => (
          <li key={k} className="grid items-center gap-6 lg:grid-cols-12 lg:gap-8">
            <div {...rv(0)} className={cx('lg:col-span-5', mirrored ? 'lg:col-start-7' : 'lg:col-start-1')}>
              <h3 className="text-lg font-bold text-text">{t(`marketing.features.${k}.title`)}</h3>
              <p className="mt-2 text-base text-text-2">{t(`marketing.features.${k}.body`)}</p>
            </div>
            <div aria-hidden="true" {...rv(1)} className={cx('lg:col-span-4', mirrored ? 'lg:col-start-2 lg:row-start-1' : 'lg:col-start-8')}>
              <Fragment k={k} />
            </div>
          </li>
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
        <div {...rv(0)} className="lg:col-span-5">
          <h2 className="text-lg font-bold text-text">{t('marketing.pricing.title')}</h2>
          <p className="mt-3 text-5xl font-bold leading-normal text-text">{t('marketing.pricing.price')}</p>
          <p className="text-lg text-text-2">{t('marketing.pricing.per')}</p>
          <p className="mt-6 text-base text-text-2">{t('marketing.pricing.lead')}</p>
        </div>
        <div {...rv(1)} className="lg:col-span-6 lg:col-start-7">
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
      <h2 {...rv(0)} className="text-3xl font-bold leading-normal text-text">
        {t('marketing.honest.title')}
      </h2>
      <div {...rv(1)} className="mt-12 grid gap-x-16 gap-y-8 md:grid-cols-2">
        {['money', 'payments', 'cloud', 'accounts'].map((key) => (
          <p key={key} className="text-lg text-text">
            {t(`marketing.honest.${key}`)}
          </p>
        ))}
      </div>
    </Section>
  );
}

/** Questions and answers as running text in two columns: each question is the medium-weight opening of its paragraph. */
function Faq() {
  const { t } = useTranslation();
  return (
    <Section id="faq">
      <Heading title={t('marketing.faq.title')} subtitle={t('marketing.faq.subtitle')} />
      <div {...rv(2)} className="mt-12 gap-x-16 lg:columns-2">
        {FAQ.map((q) => (
          <p key={q} className="mb-8 break-inside-avoid text-lg text-text-2">
            <span className="font-medium text-text">{t(`marketing.faq.${q}.q`)}</span> {t(`marketing.faq.${q}.a`)}
          </p>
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
      <div {...rv(0)} className="grid gap-8 rounded-3xl bg-primary p-8 text-primary-text md:p-14 lg:grid-cols-12 lg:items-end">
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

/** One quiet line after plenty of room: the name and year, a few links. */
function Footer() {
  const { t } = useTranslation();
  const links = [
    ['#how', 'how'],
    ['#pricing', 'pricing'],
    ['#faq', 'faq'],
  ];
  const link = 'inline-flex min-h-11 items-center text-base text-text-2 underline-offset-4 hover:text-text hover:underline';
  return (
    <footer>
      <div className="mx-auto flex w-site flex-wrap items-center gap-x-6 gap-y-1 px-4 pb-10 pt-24 md:px-6">
        <p className="mr-auto text-base text-text-2">
          {t('marketing.footer.rights')} {new Date().getFullYear()}
        </p>
        <nav aria-label={t('marketing.footer.product')} className="flex flex-wrap gap-x-6">
          {links.map(([href, key]) => (
            <a key={key} href={href} className={link}>
              {t(`marketing.nav.${key}`)}
            </a>
          ))}
          <Link to="/login" className={link}>
            {t('marketing.footer.login')}
          </Link>
        </nav>
      </div>
    </footer>
  );
}

function Home() {
  const { t } = useTranslation();
  const root = useRef(null);
  useReveal(root);
  useEffect(() => {
    const previous = document.title;
    document.title = t('marketing.docTitle');
    return () => {
      document.title = previous;
    };
  }, [t]);

  return (
    <div ref={root} className="min-h-screen-dvh text-text">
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
      <MotionRoot>
        <Home />
      </MotionRoot>
    </Area>,
  );
}
