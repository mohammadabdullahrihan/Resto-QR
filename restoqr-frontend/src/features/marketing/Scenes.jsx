import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { Badge, PriceTag, StatusChip, cx } from '../../components/ui/index.js';
import { Plate } from './HeroPhones.jsx';
import { Line } from './ProductPreview.jsx';
import { PhotoStack, Pic } from './Photos.jsx';

// Pieces of the real screens, drawn in markup with sample data and real dish photos (CC0): the guest's menu, the waiter's inbox, the
// kitchen ticket and the cashier's bill. The same soft card as the hero's (a ring-tone border, a soft panel, the screen inside), but
// without animation of their own. Decorative for assistive tech (callers hide them); nothing in them is a control, buttons are
// styled spans. Each root carries `data-ui`.

/** The soft frame of one screen. */
export function SceneCard({ className, children }) {
  return (
    <div data-ui className={cx('relative rounded-3xl border-2 border-surface bg-surface-2 p-2 elevate-lg', className)}>
      <div className="relative flex flex-col gap-3 rounded-2xl bg-bg p-3">{children}</div>
    </div>
  );
}

function Btn({ primary, children }) {
  return (
    <span
      className={cx('flex h-11 flex-1 items-center justify-center rounded-xl text-sm font-medium', primary ? 'bg-primary text-primary-text' : 'bg-surface text-text')}
    >
      {children}
    </span>
  );
}

/** A dish row with its round photo. */
function DishRow({ photoName, label, paisa, big }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface p-2">
      <Pic name={photoName} className={cx('shrink-0 rounded-full border-2 border-surface', big ? 'size-16' : 'size-12')} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-text">{label}</p>
        <PriceTag paisa={paisa} size="sm" />
      </div>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-text">
        <Plus className="size-4" />
      </span>
    </div>
  );
}

/** The guest's menu after the QR scan, a round dish photo on every row. */
export function GuestScene({ className }) {
  const { t } = useTranslation();
  return (
    <SceneCard className={className}>
      <div className="flex items-center justify-between">
        <span className="font-bold text-primary">{t('app.name')}</span>
        <Badge tone="brand">{t('marketing.preview.table')}</Badge>
      </div>
      <div className="flex gap-2 overflow-hidden">
        <span className="whitespace-nowrap rounded-full bg-primary px-3 text-sm font-medium text-primary-text">{t('marketing.preview.cat1')}</span>
        <span className="whitespace-nowrap rounded-full bg-surface px-3 text-sm text-text">{t('marketing.preview.cat2')}</span>
        <span className="whitespace-nowrap rounded-full bg-surface px-3 text-sm text-text">{t('marketing.preview.cat3')}</span>
      </div>
      <DishRow big photoName="kacchi-biryani" label={t('marketing.preview.dish1')} paisa={35000} />
      <DishRow photoName="fried-hilsa" label={t('marketing.preview.dish2')} paisa={28000} />
      <DishRow photoName="mango-lassi" label={t('marketing.preview.dish3')} paisa={9000} />
      <div className="flex h-11 items-center justify-between rounded-xl bg-primary px-4 text-sm font-medium text-primary-text">
        <span>{t('marketing.preview.cart')}</span>
        <span className="font-bold tabular-nums">৳720</span>
      </div>
    </SceneCard>
  );
}

/** One order in the waiter's inbox: overlapping round photos of what was ordered, the table, the status, the two buttons. */
export function InboxOrder({ names, table, actions = false }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3 rounded-2xl bg-surface p-3">
      <div className="flex items-center gap-3">
        <PhotoStack names={names} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-text">{table}</p>
          <p className="text-sm text-text-2">{t('marketing.scene.items', { count: names.length })}</p>
        </div>
      </div>
      <StatusChip status="placed" />
      {actions && (
        <div className="flex gap-2">
          <Btn primary>{t('marketing.scene.confirm')}</Btn>
          <Btn>{t('marketing.scene.reject')}</Btn>
        </div>
      )}
    </div>
  );
}

/** The waiter's inbox: the order that has to be confirmed, and the one behind it. */
export function WaiterScene({ className, single = false }) {
  const { t } = useTranslation();
  return (
    <SceneCard className={className}>
      <div className="flex items-center justify-between">
        <span className="font-bold text-text">{t('marketing.scene.inbox')}</span>
        <Badge tone="info">{t('roles.waiter')}</Badge>
      </div>
      <InboxOrder actions names={['kacchi-biryani', 'fried-hilsa', 'mango-lassi']} table={t('marketing.preview.table')} />
      {!single && <InboxOrder names={['gulab-jamun', 'prawn-malaikari']} table={t('marketing.scene.table7')} />}
    </SceneCard>
  );
}

/** A kitchen-board ticket line: a round photo, the quantity and the dish. The board is the real dark surface (a nested data-theme). */
function BoardLine({ photoName, label }) {
  return (
    <p className="flex items-center gap-3 text-base font-bold">
      <Pic name={photoName} className="size-10 shrink-0 rounded-full border-2 border-kds-ticket" />
      {label}
    </p>
  );
}

/** The kitchen board with one ticket whose lines carry photos, and the next one coming. */
export function KitchenScene({ className }) {
  const { t } = useTranslation();
  return (
    <SceneCard className={className}>
      <div className="flex items-center justify-between">
        <span className="font-bold text-text">{t('marketing.preview.kitchenTitle')}</span>
        <Badge tone="brand">2</Badge>
      </div>
      <div data-theme="dark" data-surface="kds" className="space-y-3 rounded-2xl p-3">
        <div className="space-y-3 rounded-xl border-l-4 border-timer-ok bg-kds-ticket p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="whitespace-nowrap text-lg font-bold">{t('marketing.preview.ticket')}</span>
            <StatusChip status="confirmed" />
          </div>
          <BoardLine photoName="kacchi-biryani" label={t('marketing.preview.item1')} />
          <BoardLine photoName="fried-hilsa" label={t('marketing.preview.item2')} />
          <p className="w-fit rounded-md bg-kds-note-bg px-2 text-base font-medium text-kds-note-fg">{t('marketing.preview.note')}</p>
        </div>
        <div className="space-y-3 rounded-xl border-l-4 border-timer-warn bg-kds-ticket p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="whitespace-nowrap text-lg font-bold">{t('marketing.preview.ticket2')}</span>
            <StatusChip status="preparing" />
          </div>
          <BoardLine photoName="mango-lassi" label={t('marketing.preview.item3')} />
        </div>
      </div>
      <span className="flex h-11 items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-text">{t('marketing.preview.start')}</span>
    </SceneCard>
  );
}

/** The cashier's bill (`compact`: two dishes, no payment buttons, no plate): the dishes with their photos, the lines the server worked out, the payment methods and a dessert plate on the corner. */
export function BillScene({ className, compact = false, methods = !compact, plate = !compact }) {
  const { t } = useTranslation();
  return (
    <SceneCard className={className}>
      <div className="flex flex-wrap items-center gap-2 pr-12">
        <span className="font-bold text-text">{t('marketing.preview.cashierTitle')}</span>
        <StatusChip status="paid" />
      </div>
      <div className="space-y-2 rounded-2xl bg-surface p-3">
        {[
          ['kacchi-biryani', 'item1', '৳350'],
          ['fried-hilsa', 'item2', '৳280'],
          ['mango-lassi', 'item3', '৳90'],
        ]
          .slice(0, compact ? 2 : 3)
          .map(([img, key, price]) => (
          <p key={key} className="flex items-center gap-3 text-sm text-text">
            <Pic name={img} className="size-10 shrink-0 rounded-full border-2 border-surface" />
            <span className="min-w-0 flex-1">{t(`marketing.preview.${key}`)}</span>
            <span className="tabular-nums text-text-2">{price}</span>
          </p>
        ))}
        <div className="space-y-2 border-t border-border-soft pt-3">
          <Line label={t('marketing.preview.subtotal')} value="৳720" />
          <Line label={t('marketing.preview.vat')} value="৳36" />
          <Line label={t('marketing.preview.service')} value="৳36" />
          <Line label={t('marketing.preview.total')} value="৳792" strong />
        </div>
      </div>
      {methods && (
        <div className="flex gap-2">
          <Btn primary>{t('marketing.preview.cash')}</Btn>
          <Btn>{t('marketing.preview.bkash')}</Btn>
          <Btn>{t('marketing.preview.nagad')}</Btn>
        </div>
      )}
      {plate && <Plate name="gulab-jamun" className="-right-4 -top-8 size-20" delay={1.4} tilt={-8} />}
    </SceneCard>
  );
}
