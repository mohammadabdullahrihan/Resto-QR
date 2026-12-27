import { useTranslation } from 'react-i18next';
import { cx, Icon3D } from '../../components/ui/index.js';
import { Group, GroupItem, Rise } from './blocks.jsx';
import { Fragment, VerifyChain } from './Fragments.jsx';
import { KitchenScene, WaiterScene } from './Scenes.jsx';
import { Plate } from './HeroPhones.jsx';

// Features after the opening one: [key, mirrored]. Alternating sides, so no two rows have the same shape.
// The round dish that breaks out of each tile's corner, like the hero's cards.
const FLOAT = { offline: 'morog-polao', money: 'gulab-jamun', refund: 'rasmalai', audit: 'beef-bhuna', separate: 'tehari', bangla: 'mango-lassi', pwa: 'samosa' };

// The 3D icon (public/brand/3d) that heads each module.
const ART = { offline: 'time', money: 'cashier', refund: 'refund', audit: 'audit', separate: 'staff', bangla: 'orders', pwa: 'qr' };

const FEATURE_ROWS = [
  ['offline', false],
  ['money', true],
  ['refund', false],
  ['audit', true],
  ['separate', false],
  ['bangla', true],
  ['pwa', false],
];

/** The check that stands between the guest and the kitchen gets a field of its own. `as` is the heading level the page's outline needs. */
export function VerifyField({ as: Heading = 'h2' }) {
  const { t } = useTranslation();
  return (
    <Rise className="grid items-center gap-8 rounded-3xl border-2 border-surface bg-surface p-6 elevate-lg md:p-10 lg:grid-cols-12 lg:gap-10">
      <div className="lg:col-span-5">
        <Heading className="text-3xl font-bold leading-normal text-text">{t('marketing.features.verify.title')}</Heading>
        <p className="mt-3 text-lg text-text-2">{t('marketing.features.verify.body')}</p>
        <VerifyChain className="mt-6" />
      </div>
      <div aria-hidden="true" className="grid items-start gap-4 sm:grid-cols-2 lg:col-span-7">
        <WaiterScene />
        <KitchenScene className="sm:mt-8" />
      </div>
    </Rise>
  );
}

/** A row of chips, one per feature below, each a link that jumps to its row. */
export function FeatureJump() {
  const { t } = useTranslation();
  return (
    <Group as="ul" className="flex flex-wrap gap-3">
      {FEATURE_ROWS.map(([k]) => (
        <GroupItem as="li" key={k}>
          <a href={`#${k}`} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-surface py-1 pl-2 pr-4 text-base font-medium text-text elevate-soft transition-lift hover:-translate-y-0.5 hover:elevate-md motion-reduce:hover:translate-y-0">
            <Icon3D name={ART[k]} size="md" />
            {t(`marketing.features.${k}.title`)}
          </a>
        </GroupItem>
      ))}
    </Group>
  );
}

/** Seven shorter modules, each beside a true-size fragment of the screen it is about. */
export function FeatureRows({ as: Heading = 'h2' }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-16 lg:space-y-24">
      {FEATURE_ROWS.map(([k, mirrored]) => (
        <li key={k} id={k} className="scroll-mt-24">
          <Group className="grid items-center gap-6 lg:grid-cols-12 lg:gap-8">
            <GroupItem className={cx('lg:col-span-5', mirrored ? 'lg:col-start-7' : 'lg:col-start-1')}>
              <Icon3D name={ART[k]} size="xl" className="mb-3" />
              <Heading className="text-2xl font-bold leading-normal text-text">{t(`marketing.features.${k}.title`)}</Heading>
              <p className="mt-2 text-lg text-text-2">{t(`marketing.features.${k}.body`)}</p>
            </GroupItem>
            <GroupItem aria-hidden="true" className={cx('lg:col-span-5', mirrored ? 'lg:col-start-1 lg:row-start-1' : 'lg:col-start-8')}>
              <div className="relative rounded-3xl bg-brand-soft p-6 md:p-8">
                <Plate name={FLOAT[k]} className={cx('-top-6 right-4 size-14 md:size-20', mirrored ? 'lg:-right-8' : 'lg:-left-8 lg:right-auto')} delay={0.3} tilt={mirrored ? 6 : -6} />
                <Fragment k={k} />
              </div>
            </GroupItem>
          </Group>
        </li>
      ))}
    </ul>
  );
}
