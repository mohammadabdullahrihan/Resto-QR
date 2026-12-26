import { useTranslation } from 'react-i18next';
import { Money, StatusChip, cx } from '../../components/ui/index.js';
import { m } from '../../components/motion/index.js';

// The picture beside the sign-in form (large screens): one soft order card, the way a table's order looks to the kitchen, with round photos of
// real dishes breaking out of it (the same CC0 photos as the home hero). Decorative: the caller hides it from assistive tech.
// Motion (Framer Motion, the sign-in screens are outside the customer's first load): the card rises, the photos drift. Reduced motion: still.

const photo = (name) => `/brand/dishes/${name}.webp`;

function Plate({ name, className, delay = 0, tilt = 0 }) {
  return (
    <m.img
      src={photo(name)}
      width={320}
      height={320}
      alt=""
      decoding="async"
      className={cx('absolute z-10 rounded-full border-4 border-surface bg-surface object-cover elevate-soft', className)}
      initial={{ rotate: tilt }}
      animate={{ y: [0, -6, 0], rotate: [tilt, tilt + 3, tilt] }}
      transition={{ duration: 6, delay, repeat: Infinity, ease: 'easeInOut' }}
    />
  );
}

function Line({ img, label, paisa }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface p-2">
      <img src={photo(img)} width={320} height={320} alt="" decoding="async" className="size-12 shrink-0 rounded-full object-cover" />
      <p className="min-w-0 flex-1 text-sm font-medium text-text">{label}</p>
      <Money paisa={paisa} className="pr-2 text-sm font-bold tabular-nums text-text" />
    </div>
  );
}

export default function LoginArt() {
  const { t } = useTranslation();
  return (
    <div className="relative mx-auto w-full max-w-sm pt-12">
      <Plate name="kacchi-biryani" className="right-6 top-0 size-24" tilt={-6} />
      <Plate name="gulab-jamun" className="-bottom-6 -left-6 size-16" delay={1.8} tilt={8} />
      <m.div
        className="relative rounded-3xl border-2 border-surface bg-surface-2 p-2 text-text elevate-lg"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.1, ease: [0.2, 0, 0, 1] }}
      >
        <div className="flex flex-col gap-3 rounded-2xl bg-bg p-4">
          <div className="pr-20">
            <p className="text-lg font-bold">{t('auth.login.art.order')}</p>
            <p className="text-sm text-text-2">{t('auth.login.art.table')}</p>
          </div>
          <StatusChip status="preparing" className="w-fit" />
          <Line img="kacchi-biryani" label={t('auth.login.art.line1')} paisa={70000} />
          <Line img="mango-lassi" label={t('auth.login.art.line2')} paisa={9000} />
          <div className="flex items-center justify-between rounded-2xl bg-primary px-4 py-3 text-primary-text">
            <span className="text-sm font-medium">{t('auth.login.art.kitchen')}</span>
            <Money paisa={79000} className="font-bold tabular-nums" />
          </div>
        </div>
      </m.div>
    </div>
  );
}
