import { useTranslation } from 'react-i18next';
import { ArrowRight, Plus } from 'lucide-react';
import { Badge, PriceTag, StatusChip, cx } from '../../components/ui/index.js';
import { Pic } from './Photos.jsx';

// Real interface fragments, drawn with the same tokens and kit pieces as the app and filled with sample data (the caption under the
// hero scene says so). They are decorative for assistive tech (the callers hide them; the text around them says the same), and
// nothing in them is a control: buttons are styled spans. Each root carries `data-ui` (a real interface fragment, not page decoration).

function Dish({ name, paisa }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-surface p-3">
      <span className="min-w-0 flex-1 text-sm font-medium leading-snug text-text">{name}</span>
      <PriceTag paisa={paisa} size="sm" />
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-text">
        <Plus className="size-4" />
      </span>
    </div>
  );
}

/** The guest's menu as it opens after the QR scan (the inside of a phone). */
export function MenuScreen() {
  const { t } = useTranslation();
  return (
    <div data-ui className="size-full">
      <div className="flex items-center justify-between bg-surface px-4 py-3">
        <span className="font-bold text-primary">{t('app.name')}</span>
        <Badge tone="brand">{t('marketing.preview.table')}</Badge>
      </div>
      <div className="space-y-3 p-3">
        <div className="flex gap-2 overflow-hidden">
          <span className="whitespace-nowrap rounded-full bg-primary px-3 text-sm font-medium text-primary-text">{t('marketing.preview.cat1')}</span>
          <span className="whitespace-nowrap rounded-full bg-surface-2 px-3 text-sm text-text">{t('marketing.preview.cat2')}</span>
          <span className="whitespace-nowrap rounded-full bg-surface-2 px-3 text-sm text-text">{t('marketing.preview.cat3')}</span>
        </div>
        <div className="space-y-2">
          <Dish name={t('marketing.preview.dish1')} paisa={35000} />
          <Dish name={t('marketing.preview.dish2')} paisa={28000} />
          <Dish name={t('marketing.preview.dish3')} paisa={9000} />
        </div>
        <div className="flex h-12 items-center justify-between rounded-xl bg-primary px-4 font-medium text-primary-text">
          <span>{t('marketing.preview.cart')}</span>
          <span className="font-bold tabular-nums">৳720</span>
        </div>
      </div>
    </div>
  );
}

/** One kitchen-board ticket, without its action button. The board is the real dark surface: a nested data-theme re-points every token inside it, whatever the page theme. */
export function KitchenTicket() {
  const { t } = useTranslation();
  return (
    <div data-ui data-theme="dark" data-surface="kds" className="size-full p-3">
      <div className="space-y-2 rounded-xl border-l-4 border-timer-ok bg-kds-ticket p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="whitespace-nowrap text-lg font-bold">{t('marketing.preview.ticket')}</span>
          <StatusChip status="confirmed" />
        </div>
        <p className="text-base font-bold">{t('marketing.preview.item1')}</p>
        <p className="text-base font-bold">{t('marketing.preview.item2')}</p>
        <p className="w-fit rounded-md bg-kds-note-bg px-2 text-base font-medium text-kds-note-fg">{t('marketing.preview.note')}</p>
      </div>
    </div>
  );
}

export function Line({ label, value, strong }) {
  return (
    <div className={cx('flex items-center justify-between gap-2', strong ? 'text-lg font-bold text-text' : 'text-sm text-text-2')}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

/** The cashier's bill: the lines the server worked out and the payment methods. `compact` drops the methods (the slip in the scene). */
export function BillFragment({ compact = false, className }) {
  const { t } = useTranslation();
  return (
    <div data-ui className={cx('space-y-2 rounded-xl bg-surface p-3', className)}>
      <Line label={t('marketing.preview.subtotal')} value="৳720" />
      <Line label={t('marketing.preview.vat')} value="৳36" />
      <Line label={t('marketing.preview.service')} value="৳36" />
      <div className="pt-1">
        <Line label={t('marketing.preview.total')} value="৳792" strong />
      </div>
      {!compact && (
        <div className="flex gap-2 pt-1">
          <span className="flex h-11 flex-1 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-text">{t('marketing.preview.cash')}</span>
          <span className="flex h-11 flex-1 items-center justify-center rounded-lg bg-surface-2 text-sm text-text">{t('marketing.preview.bkash')}</span>
          <span className="flex h-11 flex-1 items-center justify-center rounded-lg bg-surface-2 text-sm text-text">{t('marketing.preview.nagad')}</span>
        </div>
      )}
    </div>
  );
}

/** The slip standing in the 3D scene: the cashier's bill, small. */
export function ReceiptSlip() {
  const { t } = useTranslation();
  return (
    <div data-ui className="size-full space-y-2 bg-surface p-3">
      <Line label={t('marketing.preview.subtotal')} value="৳720" />
      <Line label={t('marketing.preview.vat')} value="৳36" />
      <Line label={t('marketing.preview.service')} value="৳36" />
      <div className="pt-1">
        <Line label={t('marketing.preview.total')} value="৳792" strong />
      </div>
    </div>
  );
}

// The statuses one order passes through. The four stages of the walk-through land on: placed, confirmed, preparing, paid ("ready"
// is the beat between the last two and shows in the trail).
const TRAIL = ['placed', 'confirmed', 'preparing', 'ready', 'paid'];
const STAGE_TO_TRAIL = [0, 1, 2, 4];

/**
 * One order ticket that changes with the stage (0..3): its status chip, how far along the trail it is, and, once the cashier has it,
 * the bill. Decorative: the caller hides it from assistive tech (the stage text next to it carries the meaning).
 */
export function StageTicket({ stage }) {
  const { t } = useTranslation();
  const at = STAGE_TO_TRAIL[stage] ?? 0;
  return (
    <div data-ui className="space-y-5 rounded-2xl bg-surface p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg font-bold text-text">{t('marketing.preview.ticket')}</p>
        <StatusChip key={TRAIL[at]} status={TRAIL[at]} className="motion-safe:animate-pop-in" />
      </div>
      <div className="space-y-2 text-base text-text">
        {[
          ['kacchi-biryani', 'item1'],
          ['fried-hilsa', 'item2'],
        ].map(([img, key]) => (
          <p key={key} className="flex items-center gap-3">
            <Pic name={img} eager className="size-10 shrink-0 rounded-full border-2 border-surface" />
            {t(`marketing.preview.${key}`)}
          </p>
        ))}
        <p className="w-fit rounded-md bg-warning-bg px-2 text-warning">{t('marketing.preview.note')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        {TRAIL.map((s, i) => (
          <span key={s} className="flex items-center gap-2">
            {i > 0 && <ArrowRight className="size-4 text-text-3" />}
            <StatusChip status={s} className={cx('motion-safe:transition-all duration-slow', i === at ? 'motion-safe:scale-110' : i > at && 'opacity-40')} />
          </span>
        ))}
      </div>
      <div className={cx('space-y-2 motion-safe:transition-opacity duration-slow', stage === 3 ? 'opacity-100' : 'opacity-0')}>
        <Line label={t('marketing.preview.subtotal')} value="৳720" />
        <Line label={t('marketing.preview.vat')} value="৳36" />
        <Line label={t('marketing.preview.service')} value="৳36" />
        <Line label={t('marketing.preview.total')} value="৳792" strong />
      </div>
    </div>
  );
}
