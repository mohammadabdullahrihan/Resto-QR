import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { Badge, PriceTag, StatusChip, cx } from '../../components/ui/index.js';
import { m } from '../../components/motion/index.js';
import { Line } from './ProductPreview.jsx';

// The hero picture: three soft phone-sized cards that show the real product (the guest's menu, the kitchen ticket, the cashier's bill)
// with a round photo of a real dish breaking out of each card. Flat tones from the tokens, a wide soft shadow under each card, no 3D.
// Decorative for assistive tech (the caller hides it; the text beside it says the same). Photos: CC0 (dev-assets/sample-dishes/CREDITS.md).
// Motion (Framer Motion, D40): the cards rise in one after another, lift on hover, and each photo drifts slowly. Reduced motion: still.
// On phones only the guest's menu is drawn.

const photo = (name) => `/brand/dishes/${name}.webp`;

/** A round dish photo, tilted, that sits half outside its card. `drift` is how far it floats (rem steps, see the keyframes below). */
function Plate({ name, className, delay = 0, tilt = 0 }) {
  return (
    <m.img
      src={photo(name)}
      width={320}
      height={320}
      alt=""
      decoding="async"
      className={cx('absolute z-10 rounded-full border-4 border-surface bg-surface object-cover elevate-md', className)}
      initial={{ rotate: tilt }}
      animate={{ y: [0, -6, 0], rotate: [tilt, tilt + 3, tilt] }}
      transition={{ duration: 6, delay, repeat: Infinity, ease: 'easeInOut' }}
      data-motion
    />
  );
}

/** One phone-like card: a white ring, a soft panel, the screen inside. It rises in (`order` x 120 ms) and lifts a little on hover. */
function Card({ order, className, children }) {
  return (
    <m.div
      data-ui
      data-motion
      className={cx('relative rounded-3xl border-2 border-surface bg-surface-2 p-2 elevate-lg', className)}
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -6 }}
      transition={{ duration: 0.5, delay: 0.1 + order * 0.12, ease: [0.2, 0, 0, 1] }}
    >
      <div className="relative flex h-full flex-col gap-3 rounded-2xl bg-bg p-3">{children}</div>
    </m.div>
  );
}

function Plus1() {
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-text">
      <Plus className="size-4" />
    </span>
  );
}

function MenuCard() {
  const { t } = useTranslation();
  return (
    <Card order={0} className="max-md:mx-auto max-md:w-full max-md:max-w-xs">
      <div className="flex items-center justify-between">
        <span className="font-bold text-primary">{t('app.name')}</span>
        <Badge tone="brand">{t('marketing.preview.table')}</Badge>
      </div>
      <p className="text-sm font-medium text-text-2">{t('marketing.preview.cat1')}</p>
      <div className="relative mt-12 rounded-2xl bg-surface p-3 pt-14">
        <Plate name="kacchi-biryani" className="-top-12 left-1/2 size-28 -translate-x-1/2" tilt={-6} />
        <p className="text-center text-base font-bold text-text">{t('marketing.preview.dish1')}</p>
        <div className="mt-2 flex items-center justify-between">
          <PriceTag paisa={35000} size="sm" />
          <Plus1 />
        </div>
      </div>
      {[
        ['mango-lassi', 'dish3', 9000],
        ['fried-hilsa', 'dish2', 28000],
      ].map(([img, key, paisa]) => (
        <div key={key} className="flex items-center gap-3 rounded-2xl bg-surface p-2">
          <img src={photo(img)} width={320} height={320} alt="" decoding="async" className="size-12 shrink-0 rounded-full object-cover" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-text">{t(`marketing.preview.${key}`)}</p>
            <PriceTag paisa={paisa} size="sm" />
          </div>
        </div>
      ))}
      <div className="flex h-11 items-center justify-between rounded-xl bg-primary px-4 text-sm font-medium text-primary-text">
        <span>{t('marketing.preview.cart')}</span>
        <span className="font-bold tabular-nums">৳720</span>
      </div>
    </Card>
  );
}

function TicketCard() {
  const { t } = useTranslation();
  return (
    <Card order={1} className="max-md:hidden md:mt-10">
      <div className="flex items-center justify-between">
        <span className="font-bold text-text">{t('marketing.preview.kitchenTitle')}</span>
        <Badge tone="brand">2</Badge>
      </div>
      <div className="relative space-y-3 rounded-2xl bg-surface p-3">
        <span className="block whitespace-nowrap text-base font-bold text-text">{t('marketing.preview.ticket')}</span>
        <StatusChip status="confirmed" />
        <div className="space-y-1 text-sm text-text">
          <p>{t('marketing.preview.item1')}</p>
          <p>{t('marketing.preview.item2')}</p>
          <p className="w-fit rounded-md bg-warning-bg px-2 text-warning">{t('marketing.preview.note')}</p>
        </div>
        <span className="flex h-11 items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-text">{t('marketing.preview.start')}</span>
      </div>
      <div className="relative mt-4 space-y-2 rounded-2xl bg-surface p-3">
        <Plate name="mango-lassi" className="-right-5 -top-9 size-14" delay={1.2} tilt={8} />
        <span className="block text-sm font-bold text-text">{t('marketing.preview.ticket2')}</span>
        <p className="text-sm text-text-2">{t('marketing.preview.item3')}</p>
        <StatusChip status="preparing" />
      </div>
    </Card>
  );
}

function BillCard() {
  const { t } = useTranslation();
  return (
    <Card order={2} className="max-md:hidden md:mt-4">
      <div className="flex items-center justify-between">
        <span className="font-bold text-text">{t('marketing.preview.cashierTitle')}</span>
      </div>
      <div className="relative mt-3 space-y-2 rounded-2xl bg-surface p-3">
        <Line label={t('marketing.preview.subtotal')} value="৳720" />
        <Line label={t('marketing.preview.vat')} value="৳36" />
        <Line label={t('marketing.preview.service')} value="৳36" />
        <div className="pt-1">
          <Line label={t('marketing.preview.total')} value="৳792" strong />
        </div>
        <StatusChip status="paid" />
      </div>
      <div className="flex gap-2">
        <span className="flex h-11 flex-1 items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-text">{t('marketing.preview.cash')}</span>
        <span className="flex h-11 flex-1 items-center justify-center rounded-xl bg-surface text-sm text-text">{t('marketing.preview.bkash')}</span>
      </div>
      <div className="relative h-14">
        <Plate name="gulab-jamun" className="-bottom-8 -right-4 size-24" delay={2.4} tilt={-8} />
      </div>
    </Card>
  );
}

export default function HeroPhones() {
  return (
    <div aria-hidden="true" className="grid items-start gap-4 pb-10 pt-8 md:grid-cols-3">
      <MenuCard />
      <TicketCard />
      <BillCard />
    </div>
  );
}
