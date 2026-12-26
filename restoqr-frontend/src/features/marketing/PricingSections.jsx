import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
import { Group, GroupItem, Heading, Rise, Section, SOFT_CARD } from './blocks.jsx';
import { Plate } from './HeroPhones.jsx';
import { cx } from '../../components/ui/index.js';

const FAQ = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'];

/** The one price line the owner approved (D29), on a soft card with a round dish photo breaking out of it. The figure is the picture. */
export function PriceCard({ className, titleAs: Title = 'p' }) {
  const { t } = useTranslation();
  return (
    <Rise className={cx(SOFT_CARD, 'relative pt-12 elevate-lg md:pt-14', className)}>
      <Plate name="prawn-malaikari" className="-top-10 right-6 size-24" delay={0.6} tilt={6} />
      <Title className="text-lg font-bold text-text">{t('marketing.pricing.title')}</Title>
      <p className="mt-2 text-6xl font-bold leading-normal text-text">{t('marketing.pricing.price')}</p>
      <p className="text-lg text-text-2">{t('marketing.pricing.per')}</p>
      <p className="mt-6 text-base text-text-2">{t('marketing.pricing.note')}</p>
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

/** What the price includes and what we do not do, side by side. h2 titles (the page's h1 comes first). */
export function IncludesAndNot() {
  const { t } = useTranslation();
  return (
    <div className="grid gap-12 md:grid-cols-2 lg:gap-16">
      <div>
        <h2 className="mb-6 text-2xl font-bold leading-normal text-text">{t('marketing.pricing.includesTitle')}</h2>
        <MarkList items={t('marketing.pricing.items', { returnObjects: true })} />
      </div>
      <div>
        <h2 className="mb-6 text-2xl font-bold leading-normal text-text">{t('marketing.pricing.notTitle')}</h2>
        <MarkList items={t('marketing.pricing.not', { returnObjects: true })} icon={X} tone="text-text-3" />
      </div>
    </div>
  );
}

/** Questions and answers as running text in two columns: each question is the medium-weight opening of its paragraph. */
export function Faq({ tone }) {
  const { t } = useTranslation();
  return (
    <Section id="faq" tone={tone}>
      <Heading title={t('marketing.faq.title')} subtitle={t('marketing.faq.subtitle')} />
      <Rise className="mt-12 gap-x-16 lg:columns-2">
        {FAQ.map((q) => (
          <p key={q} className="mb-8 break-inside-avoid text-lg text-text-2">
            <span className="font-medium text-text">{t(`marketing.faq.${q}.q`)}</span> {t(`marketing.faq.${q}.a`)}
          </p>
        ))}
      </Rise>
    </Section>
  );
}

/** What the product does not do, said plainly: four short paragraphs on a brand-tint band. */
export function Honest({ subtitle }) {
  const { t } = useTranslation();
  return (
    <Section id="honest" tone="soft">
      <Heading title={t('marketing.honest.title')} subtitle={subtitle} />
      <Rise className="mt-12 grid gap-x-16 gap-y-8 md:grid-cols-2">
        {['money', 'payments', 'cloud', 'accounts'].map((key) => (
          <p key={key} className="text-lg text-text">
            {t(`marketing.honest.${key}`)}
          </p>
        ))}
      </Rise>
    </Section>
  );
}
