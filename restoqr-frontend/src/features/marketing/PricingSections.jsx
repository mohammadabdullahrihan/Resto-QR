import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { ContactButtons, Group, GroupItem, Heading, Rise, Section, SOFT_CARD } from './blocks.jsx';
import { Plate } from './HeroPhones.jsx';
import { buttonClass, cx, Icon3D } from '../../components/ui/index.js';
import RoleBadge from './RoleBadge.jsx';
import { OfferPrice } from '../offer/OfferParts.jsx';
import { usePublicOffer } from '../offer/offerApi.js';
import PayBrandMark from '../../components/PayBrandMark.jsx';
import { walletOf } from '../../components/payThemes.js';
import { formatTaka } from '../../lib/money.js';
import { groupDiscountPercent, groupMonthlyPaisa } from '../../lib/pricing.js';

export const FAQ = ['q1', 'q2', 'q3', 'q4', 'q11', 'q12', 'q5', 'q6', 'q7', 'q8', 'q9', 'q13', 'q10'];

/** The two wallets the monthly price is paid with (D67), as their logos side by side. The logos' terms of use are in public/brand/pay/README.txt. */
export function PayMarks({ size = 'md', className }) {
  const { t } = useTranslation();
  return (
    <div className={cx('flex flex-wrap items-center gap-3', className)}>
      <PayBrandMark method="bkash" name={t('marketing.preview.bkash')} size={size} />
      <PayBrandMark method="nagad" name={t('marketing.preview.nagad')} size={size} />
    </div>
  );
}

/** The one price line the owner approved (D29), on a soft card with a round dish photo breaking out of it. The figure is the picture. */
export function PriceCard({ className, titleAs: Title = 'p', withActions = false }) {
  const { t } = useTranslation();
  const { offer, offsetMs } = usePublicOffer(); // while a real offer runs (D63) the price shows struck through with the time left
  return (
    <Rise className={cx(SOFT_CARD, 'relative pt-12 elevate-lg md:pt-14', className)}>
      <Plate name="prawn-malaikari" className="-top-10 right-6 size-24" delay={0.6} tilt={6} />
      <Title className="text-lg font-bold text-text">{t('marketing.pricing.title')}</Title>
      {offer ? (
        <OfferPrice offer={offer} offsetMs={offsetMs} className="mt-2" />
      ) : (
        <>
          <p className="mt-2 text-6xl font-bold leading-normal text-text">{t('marketing.pricing.price')}</p>
          <p className="text-lg text-text-2">{t('marketing.pricing.per')}</p>
        </>
      )}
      <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl bg-surface-2 px-4 py-3">
        <div>
          <p className="text-base font-bold text-text">{t('marketing.pricing.fees.setup.label')}</p>
          <p className="text-sm text-text-2">{t('marketing.pricing.fees.setup.per')}</p>
        </div>
        <p className="shrink-0 text-2xl font-bold text-text">{t('marketing.pricing.fees.setup.price')}</p>
      </div>
      <ul className="mt-6 flex flex-wrap gap-2">
        {t('marketing.pricing.facts', { returnObjects: true }).map((fact) => (
          <li key={fact} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand-soft px-3 text-sm font-medium text-brand-soft-fg">
            <Check aria-hidden="true" className="size-4" />
            {fact}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="text-base font-bold text-text">{t('marketing.pricing.payShort')}</span>
        <PayMarks size="md" />
      </div>
      <p className="mt-5 text-base text-text-2">{t('marketing.pricing.note')}</p>
      {withActions && (
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/contact" className={buttonClass({ variant: 'primary', size: 'lg' })}>
            {t('marketing.nav.contact')}
          </Link>
          <ContactButtons variant="secondary" />
        </div>
      )}
    </Rise>
  );
}

/** A list of short lines, each with a mark: a tick for what is included, a cross for what we do not do. */
export function MarkList({ items, icon: Icon = Check, tone = 'text-success' }) {
  return (
    <Group as="ul" className="space-y-4 text-lg text-text">
      {items.map((item) => (
        <GroupItem as="li" key={item} className="flex gap-3">
          <Icon aria-hidden="true" className={cx('mt-1 size-6 shrink-0', tone)} />
          <span>{item}</span>
        </GroupItem>
      ))}
    </Group>
  );
}

const FEE_CARDS = [
  { key: 'setup', art: 'rocket' },
  { key: 'outlet', art: 'kitchen' },
];

/** The two costs beside the monthly price (D70): a one-time setup and each extra outlet, as two cards of equal weight. */
export function FeeCards({ tone }) {
  const { t } = useTranslation();
  return (
    <Section id="fees" tone={tone}>
      <Heading title={t('marketing.pricing.fees.title')} subtitle={t('marketing.pricing.fees.lead')} />
      <Group as="div" className="mt-12 grid gap-6 md:grid-cols-2">
        {FEE_CARDS.map(({ key, art }) => (
          <GroupItem key={key} className={cx(SOFT_CARD, 'bg-bg')}>
            <div className="flex items-center gap-4">
              <Icon3D name={art} size="xl" className="shrink-0" />
              <h3 className="text-xl font-bold leading-normal text-text">{t(`marketing.pricing.fees.${key}.label`)}</h3>
            </div>
            <p className="mt-6 text-5xl font-bold leading-normal text-text">{t(`marketing.pricing.fees.${key}.price`)}</p>
            <p className="text-lg text-text-2">{t(`marketing.pricing.fees.${key}.per`)}</p>
            <p className="mt-5 text-lg text-text">{t(`marketing.pricing.fees.${key}.p`)}</p>
            <div className="mt-6">
              <MarkList items={t(`marketing.pricing.fees.${key}.items`, { returnObjects: true })} />
            </div>
          </GroupItem>
        ))}
      </Group>
    </Section>
  );
}

/** The regular monthly price when no offer runs (the server's default fee), and the one-time fees (D70, D74). */
const REGULAR_PAISA = 199_900;
const SETUP_PAISA = 500_000;
const EXTRA_OUTLET_PAISA = 100_000;
const setupFor = (count) => formatTaka(SETUP_PAISA + (count - 1) * EXTRA_OUTLET_PAISA);

/** The four packages by number of outlets (D80). Same features in all; only the outlet count and the package discount (D76) differ. `counts` are the examples priced on the card. */
const PLANS = [
  { key: 'starter', counts: [1], highlight: true, to: '/register' },
  { key: 'growth', counts: [2, 3], to: '/contact' },
  { key: 'business', counts: [4, 6], to: '/contact' },
  { key: 'max', counts: [11], to: '/contact' },
];

function PlanCard({ plan, fee, regular, offerOn }) {
  const { t } = useTranslation();
  const { key, counts, highlight, to } = plan;
  const first = counts[0];
  const perOutlet = Math.round(groupMonthlyPaisa(fee, first) / first);
  const lo = groupDiscountPercent(4);
  const hi = groupDiscountPercent(6);
  const vars = {
    setup: setupFor(1), setup2: setupFor(2), setup3: setupFor(3), setup4: setupFor(4), setup10: setupFor(10), setup11: setupFor(11),
    lo, hi, pct: groupDiscountPercent(11),
  };
  const items = t(`marketing.pricing.plans.${key}.items`, { returnObjects: true, ...vars });
  const soft = highlight ? 'opacity-80' : 'text-text-2';
  return (
    <GroupItem className={cx(SOFT_CARD, 'flex flex-col', highlight ? 'border-primary bg-primary text-primary-text' : 'bg-bg')}>
      <h3 className="text-2xl font-bold leading-normal">{t(`marketing.pricing.plans.${key}.name`)}</h3>
      <p className={cx('text-lg', soft)}>{t(`marketing.pricing.plans.${key}.for`)}</p>
      <div className="mt-6 min-h-8">
        {offerOn && (
          <p className={cx('text-xl', soft)}>
            <s aria-label={t('marketing.pricing.plans.was', { price: formatTaka(regular) })}>{formatTaka(regular)}</s>
          </p>
        )}
      </div>
      <p className="text-5xl font-extrabold leading-normal">{formatTaka(perOutlet)}</p>
      <p className={cx('text-base', soft)}>{t('marketing.pricing.plans.perOutlet')}</p>
      <ul className={cx('mt-4 space-y-1 text-base', highlight ? 'text-primary-text' : 'text-text')}>
        {counts.map((count) => (
          <li key={count} className="font-semibold">
            {t(count === 1 ? 'marketing.pricing.plans.total1' : 'marketing.pricing.plans.total', { count, total: formatTaka(groupMonthlyPaisa(fee, count)) })}
          </li>
        ))}
      </ul>
      <ul className="mt-6 flex-1 space-y-3 text-base">
        {items.map((item) => (
          <li key={item} className="flex gap-2.5">
            <Check aria-hidden="true" className={cx('mt-0.5 size-5 shrink-0', highlight ? 'text-primary-text' : 'text-success')} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      <Link to={to} className={cx('mt-8', buttonClass({ variant: highlight ? 'secondary' : 'primary', size: 'lg' }))}>
        {t(`marketing.pricing.plans.${key}.cta`)}
      </Link>
    </GroupItem>
  );
}

/** The packages as cards, cheapest first (D80), then what every package includes and how the discount works. Figures come from the server's own pricing functions at the live monthly price. */
export function PlanCards({ tone }) {
  const { t } = useTranslation();
  const { offer } = usePublicOffer();
  const regular = offer?.regularPaisa ?? REGULAR_PAISA;
  const fee = offer?.offerPaisa ?? regular;
  return (
    <Section id="plans" tone={tone}>
      <Heading title={t('marketing.pricing.plans.title')} subtitle={t('marketing.pricing.plans.lead')} />
      <Group as="div" className="mt-12 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        {PLANS.map((plan) => (
          <PlanCard key={plan.key} plan={plan} fee={fee} regular={regular} offerOn={Boolean(offer)} />
        ))}
      </Group>
      <div className="mt-16 grid gap-12 lg:grid-cols-2 lg:gap-x-6">
        <div>
          <h3 className="text-2xl font-bold leading-normal text-text">{t('marketing.pricing.plans.commonTitle')}</h3>
          <div className="mt-6">
            <MarkList items={t('marketing.pricing.plans.common', { returnObjects: true })} />
          </div>
        </div>
        <div>
          <h3 className="text-2xl font-bold leading-normal text-text">{t('marketing.pricing.plans.rulesTitle')}</h3>
          <div className="mt-6">
            <MarkList items={t('marketing.pricing.plans.rules', { returnObjects: true })} />
          </div>
          <p className="mt-6 text-base text-text-2">{t('marketing.pricing.plans.note')}</p>
        </div>
      </div>
    </Section>
  );
}

/** The two wallets as two separate cards, each in its own colour with its full-colour logo on a white plate (the monthly price is paid with either). */
export function WalletCards({ className, stacked = false }) {
  const { t } = useTranslation();
  return (
    <div className={cx('grid gap-4', !stacked && 'sm:grid-cols-2', className)}>
      {['bkash', 'nagad'].map((method) => {
        const look = walletOf(method);
        const name = t(`marketing.preview.${method}`);
        return (
          <div key={method} className={cx('flex items-center gap-4 rounded-3xl p-4 elevate-md transition-lift hover:-translate-y-0.5 motion-reduce:hover:translate-y-0', look.fill)}>
            <PayBrandMark method={method} name={name} size="lg" />
            <div className="min-w-0">
              <p className="text-xl font-bold leading-normal">{name}</p>
              <p className="text-base opacity-90">{t(`marketing.pricing.wallet.${method}`)}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const PAY_STEP_ART = ['card', 'receipt', 'check'];

/** How the monthly price is paid: bKash or Nagad, then the TrxID, then our hand check. The pay number is NOT shown here: it is only inside the owner's account. */
export function HowToPay({ tone }) {
  const { t } = useTranslation();
  const steps = t('marketing.pricing.paySteps', { returnObjects: true });
  return (
    <Section id="pay" tone={tone}>
      <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-x-6">
        <div className="lg:col-span-5">
          <Heading title={t('marketing.pricing.payTitle')} subtitle={t('marketing.pricing.payLead')} />
          <WalletCards stacked className="mt-8" />
          <p className="mt-6 text-base text-text-2">{t('marketing.pricing.payNote')}</p>
        </div>
        <Group as="ol" className="grid gap-4 lg:col-span-6 lg:col-start-7">
          {steps.map((step, n) => (
            <GroupItem as="li" key={step} className={cx(SOFT_CARD, 'flex items-center gap-4 bg-bg')}>
              <Icon3D name={PAY_STEP_ART[n]} size="xl" className="shrink-0" />
              <span className="text-lg text-text">{step}</span>
            </GroupItem>
          ))}
        </Group>
      </div>
    </Section>
  );
}

const INCLUDES_ART = ['dashboard', 'receipt', 'qr', 'time'];

/**
 * Every facility the price includes, grouped by who uses it (D85). A plain checklist: no pictures, the words do the work. Only what is built is listed.
 * The four groups are the four roles, so an owner can find "what does my cashier get" at a glance.
 */
export function Everything({ tone }) {
  const { t } = useTranslation();
  const groups = t('marketing.pricing.all.groups', { returnObjects: true });
  return (
    <Section tone={tone}>
      <Heading title={t('marketing.pricing.all.title')} subtitle={t('marketing.pricing.all.lead')} />
      <Group as="div" className="mt-10 grid gap-4 md:grid-cols-2 lg:gap-6">
        {groups.map((g) => (
          <GroupItem key={g.title} className={cx(SOFT_CARD, 'bg-bg')}>
            <h3 className="text-xl font-bold text-text">{g.title}</h3>
            <ul className="mt-4 space-y-3">
              {g.items.map((item) => (
                <li key={item} className="flex gap-3 text-base text-text">
                  <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-success" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </GroupItem>
        ))}
      </Group>
    </Section>
  );
}

/** What the price includes (four cards with a 3D icon each) and what we do not do (a quiet panel beside them). h2 titles (the page's h1 comes first). */
export function IncludesAndNot() {
  const { t } = useTranslation();
  const items = t('marketing.pricing.items', { returnObjects: true });
  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-x-6">
      <div className="lg:col-span-8">
        <h2 className="mb-6 text-2xl font-bold leading-normal text-text">{t('marketing.pricing.includesTitle')}</h2>
        <Group as="ul" className="grid gap-4 sm:grid-cols-2">
          {items.map((item, n) => (
            <GroupItem as="li" key={item} className={cx(SOFT_CARD, 'flex gap-4 bg-bg')}>
              <Icon3D name={INCLUDES_ART[n]} size="xl" className="shrink-0" />
              <span className="text-lg text-text">{item}</span>
            </GroupItem>
          ))}
        </Group>
      </div>
      <div className="lg:col-span-4">
        <h2 className="mb-6 text-2xl font-bold leading-normal text-text">{t('marketing.pricing.notTitle')}</h2>
        <Rise className="rounded-3xl bg-bg p-6 md:p-8">
          <MarkList items={t('marketing.pricing.not', { returnObjects: true })} icon={X} tone="text-text-3" />
        </Rise>
      </div>
    </div>
  );
}

/** The five screens the one price covers, as a row of round 3D badges with each role's name. */
export function Screens() {
  const { t } = useTranslation();
  return (
    <Section>
      <Heading title={t('marketing.pricing.screensTitle')} subtitle={t('marketing.pricing.screensLead')} />
      <Group as="ul" className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {['customer', 'waiter', 'kitchen', 'cashier', 'owner'].map((role) => (
          <GroupItem as="li" key={role} className={cx(SOFT_CARD, 'flex flex-col items-center gap-3 bg-surface text-center')}>
            <RoleBadge role={role} className="size-20" />
            <span className="text-lg font-bold text-text">{t(`marketing.roles.${role}.title`)}</span>
            <span className="text-base text-text-2">{t(`marketing.roles.${role}.p1`)}</span>
          </GroupItem>
        ))}
      </Group>
    </Section>
  );
}

/** Questions and answers as running text in two columns: each question is the medium-weight opening of its paragraph. */
export function Faq({ tone }) {
  const { t } = useTranslation();
  return (
    <Section id="faq" tone={tone}>
      <Heading title={t('marketing.faq.title')} subtitle={t('marketing.faq.subtitle')} />
      <Rise className="mt-12 gap-x-6 lg:columns-2">
        {FAQ.map((q) => (
          <div key={q} className="mb-6 break-inside-avoid rounded-3xl bg-bg p-6 elevate-soft">
            <h3 className="text-lg font-bold leading-normal text-text">{t(`marketing.faq.${q}.q`)}</h3>
            <p className="mt-2 text-lg text-text-2">{t(`marketing.faq.${q}.a`)}</p>
            {q === 'q11' && <PayMarks size="md" className="mt-4" />}
          </div>
        ))}
      </Rise>
    </Section>
  );
}

const HONEST_ART = { money: 'cashier', payments: 'card', cloud: 'qr', accounts: 'lock' };

/** What the product does not do, said plainly: four soft cards with a 3D icon each, on a brand-tint band. */
export function Honest({ subtitle }) {
  const { t } = useTranslation();
  return (
    <Section id="honest" tone="soft">
      <Heading title={t('marketing.honest.title')} subtitle={subtitle} />
      <Group as="ul" className="mt-12 grid gap-6 md:grid-cols-2">
        {Object.entries(HONEST_ART).map(([key, art]) => (
          <GroupItem as="li" key={key} className={cx(SOFT_CARD, 'flex gap-4 bg-bg')}>
            <Icon3D name={art} size="xl" className="shrink-0" />
            <div className="min-w-0">
              <p className="text-lg text-text">{t(`marketing.honest.${key}`)}</p>
              {key === 'payments' && <PayMarks size="md" className="mt-4" />}
            </div>
          </GroupItem>
        ))}
      </Group>
    </Section>
  );
}
