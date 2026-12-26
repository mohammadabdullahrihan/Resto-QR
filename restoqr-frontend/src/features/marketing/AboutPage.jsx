import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
import { ClosingCta, Group, GroupItem, Heading, Rise, Section, SOFT_CARD } from './blocks.jsx';
import { Honest, MarkList } from './PricingSections.jsx';
import { Mosaic, PhotoStack } from './Photos.jsx';
import { cx } from '../../components/ui/index.js';
import { usePageMeta } from './site.js';

// /about (docs/02 §4.0 H5): what RestoQR is and is not, who it is for, the honest limits. Only what the product is today: no team, no
// founder story, no numbers, no logos, no testimonials (PRD US-H4).
export default function AboutPage() {
  const { t } = useTranslation();
  usePageMeta('about');
  return (
    <>
      <Section>
        <Heading as="h1" inView={false} title={t('marketing.about.title')} subtitle={t('marketing.about.lead')} />
        <div className="mt-12 grid gap-8 lg:grid-cols-12 lg:items-start lg:gap-10">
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
          <Group className="grid gap-6 lg:col-span-7">
            <GroupItem className={cx(SOFT_CARD, 'bg-surface')}>
              <h2 className="text-2xl font-bold leading-normal text-text">{t('marketing.about.is.title')}</h2>
              <p className="mt-4 text-lg text-text-2">{t('marketing.about.is.p1')}</p>
              <p className="mt-4 text-lg text-text-2">{t('marketing.about.is.p2')}</p>
            </GroupItem>
            <GroupItem className={cx(SOFT_CARD, 'bg-surface')}>
              <h2 className="mb-5 text-2xl font-bold leading-normal text-text">{t('marketing.about.isNot.title')}</h2>
              <MarkList items={t('marketing.about.isNot.items', { returnObjects: true })} icon={X} tone="text-text-3" />
            </GroupItem>
          </Group>
        </div>
      </Section>
      <Section tone="alt">
        <Rise className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="text-3xl font-bold leading-normal text-text">{t('marketing.about.who.title')}</h2>
            <PhotoStack className="mt-6" size="size-16" names={['beef-bhuna', 'chicken-roast', 'koi-fish-fry', 'milk-tea']} />
          </div>
          <div className="lg:col-span-7 lg:col-start-6">
            <MarkList items={t('marketing.about.who.items', { returnObjects: true })} icon={Check} />
          </div>
        </Rise>
      </Section>
      <Honest subtitle={t('marketing.about.limitsLead')} />
      <ClosingCta />
    </>
  );
}
