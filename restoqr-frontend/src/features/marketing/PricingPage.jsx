import { useTranslation } from 'react-i18next';
import { ClosingCta, Heading, Section } from './blocks.jsx';
import { Faq, IncludesAndNot, PriceCard, Screens } from './PricingSections.jsx';
import { PlateSpread, Strip } from './Photos.jsx';
import { usePageMeta } from './site.js';

// /pricing (docs/02 §4.0 H4): the one price line the owner approved (D29), what it includes and what we do not do, the questions people ask.
// Still ONE plan: no plan table (PRD NG-17).
export default function PricingPage() {
  const { t } = useTranslation();
  usePageMeta('pricing');
  return (
    <>
      <Section>
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-x-6">
          <div className="lg:col-span-6">
            <Heading as="h1" inView={false} title={t('marketing.pricing.h1')} subtitle={t('marketing.pricing.pageLead')} />
          </div>
          <PriceCard withActions className="mt-6 bg-surface lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:mt-0 lg:self-center" />
          <PlateSpread className="max-w-xs max-lg:mx-auto lg:col-span-6" />
        </div>
      </Section>
      <Section tone="alt">
        <IncludesAndNot />
        <Strip
          className="mt-16"
          tiles={[
            ['beef-bhuna', 'aspect-4/3'],
            ['bhuna-khichuri', 'aspect-square'],
            ['chicken-roast', 'aspect-square'],
            ['koi-fish-fry', 'aspect-4/3'],
          ]}
        />
      </Section>
      <Screens />
      <Faq tone="alt" />
      <ClosingCta />
    </>
  );
}
