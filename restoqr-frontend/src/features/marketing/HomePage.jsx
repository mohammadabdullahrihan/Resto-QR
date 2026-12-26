import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Check } from 'lucide-react';
import { StatusChip, buttonClass, cx } from '../../components/ui/index.js';
import { m } from '../../components/motion/index.js';
import HeroStage from './HeroStage.jsx';
import RoleBadge from './RoleBadge.jsx';
import { ClosingCta, Group, GroupItem, Heading, MoreLink, Rise, Section, SOFT_CARD } from './blocks.jsx';
import { Fragment, VerifyFragment } from './Fragments.jsx';
import { PriceCard } from './PricingSections.jsx';
import { Strip } from './Photos.jsx';
import { photo, photoSize, ROLES, STEPS, usePageMeta } from './site.js';

// The public home at "/" (docs/02 §4.0 H1, PRD Epic H): short. The promise and three product cards, the four steps in a line each,
// who gets what, three feature highlights, the one price line, a way to get in touch. Every block links to its full page.
// Static copy, no data, no cookies, no third-party script. Only claims the product keeps today: no testimonials, no customer logos,
// no numbers other than the one price line the owner approved (D29), no stars.
//
// Look: the hero's soft rounded cards with wide soft shadows and real round dish photos (CC0, see dev-assets/sample-dishes/CREDITS.md),
// flat tones from the tokens, no gradients, no 3D. Motion is Framer Motion through components/motion; nothing waits for it.

// One real dish photo (4:3), one role and the status the order has at that step, for each of the four steps.
const JOURNEY = [
  { photo: 'morog-polao', role: 'customer', status: 'placed' },
  { photo: 'steamed-hilsa', role: 'waiter', status: 'confirmed' },
  { photo: 'beef-bhuna', role: 'kitchen', status: 'preparing' },
  { photo: 'rasmalai', role: 'cashier', status: 'paid' },
];

/**
 * One dominant object: the animated stage runs the full width of the screen (the guest's menu, the kitchen ticket and the bill, with dish
 * photos and live chips floating around them), and the headline, the line under it and the one action sit below it on the same warm ground.
 * On a phone the order is headline, action, stage, text, so the title is still the first thing read.
 */
function Hero() {
  const { t } = useTranslation();
  return (
    <section className="overflow-hidden bg-brand-soft pb-14 pt-6 md:pt-10">
      <div className="mx-auto flex w-full flex-col px-4 md:px-6">
        <Group inView={false} className="contents">
          <GroupItem as="h1" className="relative z-10 order-1 mx-auto max-w-5xl text-4xl font-bold leading-normal text-text md:text-5xl lg:order-2 lg:mt-4 lg:text-center">
            {t('marketing.hero.title')}
          </GroupItem>
          <GroupItem as="p" className="relative z-10 order-4 mx-auto mt-6 max-w-3xl text-pretty text-lg text-text lg:text-center lg:text-xl">
            {t('marketing.hero.body')}
          </GroupItem>
          <GroupItem className="relative z-10 order-2 mt-6 lg:order-3">
            <div className="flex flex-wrap gap-3 lg:justify-center">
              <Link to="/login" className={buttonClass({ variant: 'primary', size: 'lg' })}>
                {t('marketing.hero.login')}
                <ArrowRight aria-hidden="true" className="size-5" />
              </Link>
              <Link to="/how-it-works" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
                {t('marketing.hero.how')}
              </Link>
            </div>
            <p className="mt-5 text-base text-text-2 lg:text-center">
              {[t('marketing.hero.note'), t('marketing.hero.noCommission'), t('marketing.features.bangla.title')].map((item) => item.replace(/[.।]$/, '')).join(' · ')}
            </p>
          </GroupItem>
        </Group>
        <div className="order-3 mt-6 lg:order-1 lg:mt-0">
          <p className="sr-only">{t('marketing.preview.label')}</p>
          <HeroStage />
        </div>
        <p className="relative z-10 order-5 mt-4 text-base text-text-2 lg:text-center">{t('marketing.preview.caption')}</p>
      </div>
    </section>
  );
}

/**
 * The order's journey on a white band. A track of four role nodes joined by a line
 * that fills one segment after another as it scrolls into view; under it four photo cards, each showing the status the order has at that step.
 * Decorative parts are hidden from assistive tech; the list and its text stay a plain ordered list.
 */
function Steps() {
  const { t } = useTranslation();
  return (
    <section className="scroll-mt-16 bg-surface py-16 md:py-24">
      <div className="mx-auto w-site px-4 md:px-6">
        <Heading title={t('marketing.how.title')} subtitle={t('marketing.how.subtitle')} />
        <div aria-hidden="true" className="mt-14 hidden grid-cols-4 gap-6 lg:grid">
          {JOURNEY.map((step, i) => (
            <div key={step.role} className="flex items-center">
              <m.span
                className="relative z-10 flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-primary-text elevate-md"
                initial={{ opacity: 0.4, scale: 0.7 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true, amount: 0.8 }}
                transition={{ type: 'spring', stiffness: 200, damping: 16, delay: i * 0.55 }}
                data-motion
              >
                <RoleBadge role={step.role} className="size-14 bg-transparent text-primary-text" />
              </m.span>
              {i < JOURNEY.length - 1 && (
                <span className="relative -ml-2 h-1.5 flex-1 overflow-hidden rounded-full bg-brand-soft-2">
                  <m.span
                    className="absolute inset-0 origin-left rounded-full bg-primary"
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: 1 }}
                    viewport={{ once: true, amount: 0.8 }}
                    transition={{ duration: 0.55, ease: 'easeInOut', delay: i * 0.55 + 0.3 }}
                    data-motion
                  />
                </span>
              )}
            </div>
          ))}
        </div>
        <Group as="ol" className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((key, i) => (
            <GroupItem as="li" key={key} className={cx('rounded-3xl border-2 border-surface bg-bg p-3 elevate-lg transition-lift hover:-translate-y-2 hover:elevate-raised motion-reduce:hover:translate-y-0', i % 2 === 1 && 'lg:mt-10')}>
              <div className="relative">
                <img src={photo(JOURNEY[i].photo)} {...photoSize(JOURNEY[i].photo)} alt="" loading="lazy" decoding="async" className="aspect-4/3 w-full rounded-2xl object-cover" />
                <RoleBadge role={JOURNEY[i].role} className="absolute -bottom-5 left-4 size-12 border-4 border-bg" />
              </div>
              <div className="px-3 pb-3 pt-9">
                <p className="text-base font-medium text-primary">{t('marketing.how.stepLabel', { n: i + 1 })}</p>
                <h3 className="mt-1 text-xl font-bold leading-normal text-text">{t(`marketing.how.${key}.title`)}</h3>
                <p className="mt-2 text-base text-text-2">{t(`marketing.home.${key}`)}</p>
                <div aria-hidden="true" className="mt-4">
                  <StatusChip status={JOURNEY[i].status} />
                </div>
              </div>
            </GroupItem>
          ))}
        </Group>
        <Rise className="mt-10">
          <MoreLink to="/how-it-works">{t('marketing.home.howMore')}</MoreLink>
        </Rise>
      </div>
    </section>
  );
}

/** Who gets what, in one line each: the heading stays beside a soft card that lists the five roles. */
function Roles() {
  const { t } = useTranslation();
  return (
    <Section>
      <div className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-16">
        <div className="lg:col-span-5">
          <Heading title={t('marketing.roles.title')} subtitle={t('marketing.roles.subtitle')} />
          <Rise className="mt-6">
            <MoreLink to="/how-it-works">{t('marketing.home.rolesMore')}</MoreLink>
          </Rise>
          <Strip
            cols="grid-cols-3"
            className="mt-10 max-w-md"
            tiles={[
              ['morog-polao', 'aspect-3/4'],
              ['tehari', 'aspect-square'],
              ['khashi-rezala', 'aspect-3/4'],
            ]}
          />
        </div>
        <Rise className={cx(SOFT_CARD, 'bg-surface elevate-lg lg:col-span-7')}>
          <ul className="divide-y divide-border-soft">
            {ROLES.map((key) => (
              <li key={key} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
                <RoleBadge role={key} />
                <div>
                  <h3 className="text-lg font-bold text-text">{t(`marketing.roles.${key}.title`)}</h3>
                  <p className="text-base text-text-2">{t(`marketing.roles.${key}.p1`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </Rise>
      </div>
    </Section>
  );
}

/** Three of the features that matter most, each with its true-size fragment. */
function Highlights() {
  const { t } = useTranslation();
  return (
    <Section tone="soft">
      <Heading title={t('marketing.features.title')} subtitle={t('marketing.features.subtitle')} />
      <Group as="ul" className="mt-12 grid gap-6 lg:grid-cols-3">
        {['verify', 'money', 'offline'].map((k) => (
          <GroupItem as="li" key={k} className={cx(SOFT_CARD, 'flex flex-col bg-surface')}>
            <h3 className="text-xl font-bold leading-normal text-text">{t(`marketing.features.${k}.title`)}</h3>
            <p className="mt-2 flex-1 text-base text-text-2">{t(`marketing.features.${k}.body`)}</p>
            <div aria-hidden="true" className="mt-6">
              {k === 'verify' ? (
                <VerifyFragment />
              ) : (
                <div className="rounded-2xl bg-surface-2 p-3">
                  <Fragment k={k} />
                </div>
              )}
            </div>
          </GroupItem>
        ))}
      </Group>
      <Rise className="mt-8">
        <MoreLink soft to="/features">
          {t('marketing.home.featuresMore')}
        </MoreLink>
      </Rise>
    </Section>
  );
}

/** The one price line: the figure on a soft card, two things worth knowing beside it, a link to the full page. */
function PriceLine() {
  const { t } = useTranslation();
  const items = t('marketing.pricing.items', { returnObjects: true });
  return (
    <Section tone="alt">
      <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
        <PriceCard titleAs="h2" className="bg-bg lg:col-span-5" />
        <div className="lg:col-span-6 lg:col-start-7">
          <Rise>
            <p className="text-2xl font-bold leading-normal text-text">{t('marketing.pricing.lead')}</p>
            <ul className="mt-6 space-y-4 text-lg text-text">
              {[items[1], items[3]].map((item) => (
                <li key={item} className="flex gap-3">
                  <Check aria-hidden="true" className="mt-1 size-6 shrink-0 text-success" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6">
              <MoreLink to="/pricing">{t('marketing.home.priceMore')}</MoreLink>
            </div>
          </Rise>
          <Strip
            cols="grid-cols-3"
            className="mt-10 max-w-md"
            tiles={[
              ['beef-bhuna', 'aspect-square'],
              ['bhuna-khichuri', 'aspect-4/3'],
              ['chicken-roast', 'aspect-square'],
            ]}
          />
        </div>
      </div>
    </Section>
  );
}

export default function HomePage() {
  usePageMeta('home');
  return (
    <>
      <Hero />
      <Steps />
      <Roles />
      <Highlights />
      <PriceLine />
      <ClosingCta />
    </>
  );
}
