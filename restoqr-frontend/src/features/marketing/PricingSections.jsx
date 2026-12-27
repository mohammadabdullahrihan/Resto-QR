import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { ContactButtons, Group, GroupItem, Heading, Rise, Section, SOFT_CARD } from './blocks.jsx';
import { Plate } from './HeroPhones.jsx';
import { buttonClass, cx, Icon3D } from '../../components/ui/index.js';
import RoleBadge from './RoleBadge.jsx';

const FAQ = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10'];

/** The one price line the owner approved (D29), on a soft card with a round dish photo breaking out of it. The figure is the picture. */
export function PriceCard({ className, titleAs: Title = 'p', withActions = false }) {
  const { t } = useTranslation();
  return (
    <Rise className={cx(SOFT_CARD, 'relative pt-12 elevate-lg md:pt-14', className)}>
      <Plate name="prawn-malaikari" className="-top-10 right-6 size-24" delay={0.6} tilt={6} />
      <Title className="text-lg font-bold text-text">{t('marketing.pricing.title')}</Title>
      <p className="mt-2 text-6xl font-bold leading-normal text-text">{t('marketing.pricing.price')}</p>
      <p className="text-lg text-text-2">{t('marketing.pricing.per')}</p>
      <ul className="mt-6 flex flex-wrap gap-2">
        {t('marketing.pricing.facts', { returnObjects: true }).map((fact) => (
          <li key={fact} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand-soft px-3 text-sm font-medium text-brand-soft-fg">
            <Check aria-hidden="true" className="size-4" />
            {fact}
          </li>
        ))}
      </ul>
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

const INCLUDES_ART = ['dashboard', 'receipt', 'qr', 'time'];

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
            <p className="text-lg text-text">{t(`marketing.honest.${key}`)}</p>
          </GroupItem>
        ))}
      </Group>
    </Section>
  );
}
