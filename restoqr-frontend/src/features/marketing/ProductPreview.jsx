import { useTranslation } from 'react-i18next';
import { ArrowRight, Plus } from 'lucide-react';
import { Badge, buttonClass, PriceTag, StatusChip, cx } from '../../components/ui/index.js';

// Screens drawn with the same tokens and kit pieces as the app: the guest's menu in a phone, the kitchen board in a laptop,
// the cashier's bill on a second phone, and one order's journey (OrderTrail). They are illustrations with sample data (the
// caption under them says so), decorative for assistive tech (aria-hidden; the text around them says the same), and nothing in
// them is a control: buttons are styled spans. Each root carries `data-ui` (a real interface fragment, not page decoration).
// The device bezels are always dark, in both themes; the kitchen screen is the real dark board.

function Phone({ children }) {
  return (
    <div data-ui className="mx-auto w-full max-w-xs rounded-3xl bg-kds-board p-2">
      <div className="mx-auto mb-1 h-1 w-16 rounded-full bg-kds-edge" />
      <div className="overflow-hidden rounded-2xl bg-bg">{children}</div>
    </div>
  );
}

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

function CustomerPhone() {
  const { t } = useTranslation();
  return (
    <Phone>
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
    </Phone>
  );
}

function Ticket({ title, tone, status, lines, note, action }) {
  return (
    <div className={cx('space-y-2 rounded-xl border-l-4 bg-kds-ticket p-3', tone)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="whitespace-nowrap text-lg font-bold">{title}</span>
        <StatusChip status={status} />
      </div>
      {lines.map((l) => (
        <p key={l} className="text-base font-bold">
          {l}
        </p>
      ))}
      {note && <p className="w-fit rounded-md bg-kds-note-bg px-2 text-base font-medium text-kds-note-fg">{note}</p>}
      {action}
    </div>
  );
}

function KitchenLaptop() {
  const { t } = useTranslation();
  return (
    <div data-ui className="mx-auto w-full max-w-2xl">
      <div className="rounded-t-2xl bg-kds-board p-2">
        {/* The board is the real dark surface: nested data-theme re-points every token inside it, whatever the page theme. */}
        <div data-theme="dark" data-surface="kds" className="rounded-xl p-4">
          <p className="mb-3 font-bold">{t('marketing.preview.kitchenTitle')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Ticket
              title={t('marketing.preview.ticket')}
              tone="border-timer-ok"
              status="confirmed"
              lines={[t('marketing.preview.item1'), t('marketing.preview.item2')]}
              note={t('marketing.preview.note')}
              action={<span className={buttonClass({ variant: 'primary', className: 'w-full' })}>{t('marketing.preview.start')}</span>}
            />
            <Ticket title={t('marketing.preview.ticket2')} tone="border-timer-warn" status="preparing" lines={[t('marketing.preview.item3')]} />
          </div>
        </div>
      </div>
      <div className="mx-auto h-3 w-full rounded-b-3xl bg-kds-ticket-2" />
    </div>
  );
}

function Line({ label, value, strong }) {
  return (
    <div className={cx('flex items-center justify-between', strong ? 'text-lg font-bold text-text' : 'text-sm text-text-2')}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function CashierPhone() {
  const { t } = useTranslation();
  return (
    <Phone>
      <div className="flex items-center gap-3 bg-surface px-4 py-3">
        <span className="flex-1 font-bold text-text">{t('marketing.preview.cashierTitle')}</span>
        <Badge tone="neutral">{t('marketing.preview.table')}</Badge>
      </div>
      <div className="space-y-3 p-3">
        <div className="space-y-2 rounded-xl bg-surface p-3">
          <Line label={t('marketing.preview.subtotal')} value="৳720" />
          <Line label={t('marketing.preview.vat')} value="৳36" />
          <Line label={t('marketing.preview.service')} value="৳36" />
          <div className="pt-2">
            <Line label={t('marketing.preview.total')} value="৳792" strong />
          </div>
        </div>
        <p className="text-sm text-text-2">{t('marketing.preview.method')}</p>
        <div className="flex gap-2">
          <span className="flex h-11 flex-1 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-text">{t('marketing.preview.cash')}</span>
          <span className="flex h-11 flex-1 items-center justify-center rounded-lg bg-surface text-sm text-text">{t('marketing.preview.bkash')}</span>
          <span className="flex h-11 flex-1 items-center justify-center rounded-lg bg-surface text-sm text-text">{t('marketing.preview.nagad')}</span>
        </div>
      </div>
    </Phone>
  );
}

/** One order and the statuses it passes through, from the same StatusChip the staff screens use. Decorative: the caller hides it. */
export function OrderTrail() {
  const { t } = useTranslation();
  return (
    <div data-ui className="space-y-5 rounded-2xl bg-surface p-5 md:p-6">
      <p className="text-lg font-bold text-text">{t('marketing.preview.ticket')}</p>
      <div className="space-y-1 text-base text-text">
        <p>{t('marketing.preview.item1')}</p>
        <p>{t('marketing.preview.item2')}</p>
        <p className="w-fit rounded-md bg-warning-bg px-2 text-warning">{t('marketing.preview.note')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        {['placed', 'confirmed', 'preparing', 'ready', 'paid'].map((s, i) => (
          <span key={s} className="flex items-center gap-2">
            {i > 0 && <ArrowRight className="size-4 text-text-3" />}
            <StatusChip status={s} />
          </span>
        ))}
      </div>
      <Line label={t('marketing.preview.total')} value="৳792" strong />
    </div>
  );
}

export default function ProductPreview() {
  const { t } = useTranslation();
  return (
    <div>
      <div aria-hidden="true" className="grid items-center gap-8 md:grid-cols-2 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <CustomerPhone />
        </div>
        <div className="md:order-first md:col-span-2 lg:order-none lg:col-span-6">
          <KitchenLaptop />
        </div>
        <div className="lg:col-span-3">
          <CashierPhone />
        </div>
      </div>
      <p className="mt-8 text-center text-base text-text-2">{t('marketing.preview.caption')}</p>
    </div>
  );
}
