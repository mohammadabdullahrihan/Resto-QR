import { useTranslation } from 'react-i18next';
import { ArrowRight, X } from 'lucide-react';
import { ClosingCta, Group, GroupItem, Heading, Rise, Section, SOFT_CARD } from './blocks.jsx';
import { Honest } from './PricingSections.jsx';
import RoleBadge from './RoleBadge.jsx';
import { Mosaic, PhotoStack } from './Photos.jsx';
import { cx, Icon3D } from '../../components/ui/index.js';
import { usePageMeta } from './site.js';

// /about (docs/02 §4.0 H5): what RestoQR is and is not, who it is for, the honest limits. Only what the product is today: no team, no
// founder story, no numbers, no logos, no testimonials (PRD US-H4).
const FLOW = ['customer', 'waiter', 'kitchen', 'cashier', 'owner'];
const WHO_ART = ['table', 'time', 'dashboard'];

export default function AboutPage() {
  const { t } = useTranslation();
  usePageMeta('about');
  return (
    <>
      <Section>
        <Heading as="h1" inView={false} title={t('marketing.about.title')} subtitle={t('marketing.about.lead')} />
        <div className="mt-12 grid gap-8 lg:grid-cols-12 lg:gap-10">
          <Mosaic
            className="max-lg:order-first lg:sticky lg:top-24 lg:col-span-5"
            left={[
              ['tehari', 'aspect-4/3'],
              ['steamed-hilsa', 'aspect-square'],
              ['khashi-rezala', 'aspect-4/3'],
            ]}
            right={[
              ['morog-polao', 'aspect-3/4'],
              ['samosa', 'aspect-square'],
              ['rasmalai', 'aspect-3/4'],
            ]}
          />
          <Rise className={cx(SOFT_CARD, 'bg-surface md:p-8 lg:col-span-7 lg:flex lg:flex-col lg:justify-center')}>
            <h2 className="text-2xl font-bold leading-normal text-text">{t('marketing.about.is.title')}</h2>
            <p className="mt-4 text-lg text-text-2">{t('marketing.about.is.p1')}</p>
            <ol className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-4">
              {FLOW.map((role, n) => (
                <li key={role} className="flex items-center gap-2">
                  {n > 0 && <ArrowRight aria-hidden="true" className="size-4 text-text-3" />}
                  <span className="flex flex-col items-center gap-1">
                    <RoleBadge role={role} className="size-14" />
                    <span className="text-sm font-medium text-text">{t(`marketing.roles.${role}.title`)}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-6 text-lg text-text-2">{t('marketing.about.is.p2')}</p>
          </Rise>
        </div>
      </Section>
      <Section tone="alt">
        <Heading title={t('marketing.about.isNot.title')} />
        <Group as="ul" className="mt-10 grid gap-4 md:grid-cols-2">
          {t('marketing.about.isNot.items', { returnObjects: true }).map((item) => (
            <GroupItem as="li" key={item} className={cx(SOFT_CARD, 'flex gap-4 bg-bg')}>
              <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft">
                <X className="size-5 text-brand-soft-fg" />
              </span>
              <p className="text-lg text-text">{item}</p>
            </GroupItem>
          ))}
        </Group>
      </Section>
      <Section>
        <Rise className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="text-3xl font-bold leading-normal text-text">{t('marketing.about.who.title')}</h2>
            <PhotoStack className="mt-6" size="size-16" names={['beef-bhuna', 'chicken-roast', 'koi-fish-fry', 'milk-tea']} />
          </div>
          <ul className="grid gap-4 lg:col-span-8 lg:grid-cols-3">
            {t('marketing.about.who.items', { returnObjects: true }).map((item, n) => (
              <li key={item} className={cx(SOFT_CARD, 'flex flex-col gap-3 bg-surface')}>
                <Icon3D name={WHO_ART[n]} size="xl" />
                <p className="text-lg text-text">{item}</p>
              </li>
            ))}
          </ul>
        </Rise>
      </Section>
      <Honest subtitle={t('marketing.about.limitsLead')} />
      <ClosingCta />
    </>
  );
}
