import { useTranslation } from 'react-i18next';
import { ClosingCta, Heading, Section } from './blocks.jsx';
import { FeatureJump, FeatureRows, VerifyField } from './FeatureSections.jsx';
import Connects from './Connects.jsx';
import { usePageMeta } from './site.js';

// /features (docs/02 §4.0 H2): every feature as its own row with a true-size fragment of the screen it is about.
export default function FeaturesPage() {
  const { t } = useTranslation();
  usePageMeta('features');
  return (
    <>
      <Section className="pb-8">
        <Heading as="h1" inView={false} title={t('marketing.features.title')} subtitle={t('marketing.features.subtitle')} />
        <div className="mt-8">
          <FeatureJump />
        </div>
        <div className="mt-12">
          <VerifyField />
        </div>
        <div className="mt-20">
          <FeatureRows />
        </div>
      </Section>
      <Connects tone="alt" />
      <ClosingCta />
    </>
  );
}
