import { useTranslation } from 'react-i18next';
import { ClosingCta, Heading, Section } from './blocks.jsx';
import { Everything, Faq, FAQ, FeeCards, HowToPay, PlanCards, IncludesAndNot, PriceCard, Screens } from './PricingSections.jsx';
import Compare from './CompareSection.jsx';
import { PlateSpread, Strip } from './Photos.jsx';
import { usePublicOffer } from '../offer/offerApi.js';
import { siteOrigin, useJsonLd, usePageMeta } from './site.js';

const FEE_PAISA = 199_900; // the regular monthly fee (docs/02 §4.0, D29); a running offer lowers what is asked today

// /pricing (docs/02 §4.0 H4): the one price line the owner approved (D29), what it includes and what we do not do, the questions people ask.
// Packages by number of outlets (D80, which lifted the plan-table part of PRD NG-17): the same features in every package, only the outlet count and the package discount differ.
export default function PricingPage() {
  const { t } = useTranslation();
  usePageMeta('pricing');
  const { offer } = usePublicOffer();
  // Structured data says only what the page says: the price asked now (with the date an offer ends), and the questions and answers shown below.
  useJsonLd('pricing-app', {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'RestoQR',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: `${siteOrigin()}/pricing`,
    inLanguage: ['bn', 'en'],
    description: t('marketing.meta.pricing.description'),
    offers: {
      '@type': 'Offer',
      priceCurrency: 'BDT',
      price: String((offer?.offerPaisa ?? FEE_PAISA) / 100),
      ...(offer?.endsAt ? { priceValidUntil: String(offer.endsAt).slice(0, 10) } : {}),
      availability: 'https://schema.org/InStock',
    },
  });
  useJsonLd('pricing-faq', {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map((q) => ({
      '@type': 'Question',
      name: t(`marketing.faq.${q}.q`),
      acceptedAnswer: { '@type': 'Answer', text: t(`marketing.faq.${q}.a`) },
    })),
  });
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
      <PlanCards tone="alt" />
      <FeeCards tone="soft" />
      <Section>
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
      <Everything tone="alt" />
      <Compare />
      <HowToPay tone="soft" />
      <Screens />
      <Faq tone="alt" />
      <ClosingCta />
    </>
  );
}
