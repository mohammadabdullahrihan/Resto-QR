import { useTranslation } from 'react-i18next';
import { Bell, Check, Clock, Printer, QrCode } from 'lucide-react';
import { Avatar, Badge, Icon3D, PriceTag, StatCard, StatusChip, cx } from '../../components/ui/index.js';
import { ScrollReveal } from '../../components/motion/index.js';
import { Heading, Section, SOFT_CARD } from './blocks.jsx';
import { Fragment } from './Fragments.jsx';
import { Pic } from './Photos.jsx';

// The home page's tour of every screen the product has: the guest's order tracker, the waiter's tables, and the owner's side
// (dashboard, menu, tables and QR, report, refunds, audit log, staff, settings). Each tile is a true-size piece of the real screen drawn
// with the app's own tokens and kit pieces and filled with sample data (the section line says so). The pictures are decorative for
// assistive tech (aria-hidden); the title and the sentence under it carry the meaning. Nothing in them is a control.

/** A switch drawn as a picture (the real one is a control; this one only shows its state). */
function SwitchPic({ on }) {
  return (
    <span aria-hidden="true" className={cx('flex h-6 w-11 shrink-0 items-center rounded-full p-0.5', on ? 'justify-end bg-primary' : 'justify-start bg-border')}>
      <span className="size-5 rounded-full bg-surface" />
    </span>
  );
}

/** One row of a list inside a fragment: a left part and a right part on a soft ground. */
function Row({ children, className }) {
  return <div className={cx('flex items-center gap-3 rounded-xl bg-surface p-3 text-sm text-text', className)}>{children}</div>;
}

function DashboardFragment() {
  const { t } = useTranslation();
  // Seven days of sales as bars: whole height classes (never computed), the last one the day in progress.
  const bars = ['h-10', 'h-14', 'h-12', 'h-20', 'h-16', 'h-24', 'h-28'];
  return (
    <div data-ui className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <StatCard label={t('marketing.tour.dashboard.orders')} value="48" className="p-3" />
        <StatCard label={t('marketing.tour.dashboard.sales')} value="৳42,500" className="p-3" />
        <StatCard label={t('marketing.tour.dashboard.open')} value="8" className="p-3" />
      </div>
      <div className="flex items-end gap-2 rounded-xl bg-surface p-3">
        {bars.map((h, i) => (
          <span key={h} className={cx('w-full rounded-md', h, i === bars.length - 1 ? 'bg-primary' : 'bg-brand-soft-2')} />
        ))}
      </div>
    </div>
  );
}

function TrackerFragment() {
  const { t } = useTranslation();
  const steps = [
    ['sent', 'done'],
    ['confirmed', 'done'],
    ['cooking', 'now'],
    ['ready', 'next'],
  ];
  return (
    <div data-ui className="space-y-2">
      {steps.map(([k, state]) => (
        <Row key={k} className={state === 'next' ? 'text-text-3' : undefined}>
          <span
            className={cx(
              'flex size-8 shrink-0 items-center justify-center rounded-full',
              state === 'done' && 'bg-success-bg text-success',
              state === 'now' && 'bg-primary text-primary-text',
              state === 'next' && 'bg-surface-2 text-text-3',
            )}
          >
            {state === 'done' ? <Check className="size-4" /> : <Clock className="size-4" />}
          </span>
          <span className={cx('min-w-0 flex-1', state === 'now' && 'font-bold')}>{t(`marketing.tour.tracker.${k}`)}</span>
          {state === 'now' && <StatusChip status="preparing" />}
        </Row>
      ))}
    </div>
  );
}

function WaiterFragment() {
  const { t } = useTranslation();
  return (
    <div data-ui className="space-y-2">
      <Row>
        <span className="min-w-0 flex-1 font-medium">{t('marketing.tour.waiter.t2')}</span>
        <Badge tone="neutral">{t('marketing.tour.waiter.free')}</Badge>
      </Row>
      <Row>
        <span className="min-w-0 flex-1 font-medium">{t('marketing.preview.table')}</span>
        <StatusChip status="placed" />
      </Row>
      <Row>
        <span className="min-w-0 flex-1 font-medium">{t('marketing.tour.waiter.t5')}</span>
        <Badge tone="warning" icon={Bell}>
          {t('marketing.tour.waiter.call')}
        </Badge>
      </Row>
      <Row>
        <span className="min-w-0 flex-1 font-medium">{t('marketing.scene.table7')}</span>
        <Badge tone="teal">{t('marketing.tour.waiter.bill')}</Badge>
      </Row>
    </div>
  );
}

function TablesFragment() {
  const { t } = useTranslation();
  return (
    <div data-ui className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="flex flex-col items-center gap-1 rounded-xl bg-surface p-2 text-sm font-medium text-text">
            <QrCode className="size-9 text-text" strokeWidth={1.5} />
            <span className="tabular-nums">{t('marketing.tour.tables.table', { n })}</span>
          </div>
        ))}
      </div>
      <div className="flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-text">
        <Printer className="size-4" />
        {t('marketing.tour.tables.print')}
      </div>
    </div>
  );
}

function MenuFragment() {
  const { t } = useTranslation();
  const rows = [
    ['kacchi-biryani', 'dish1', 35000, true],
    ['fried-hilsa', 'dish2', 28000, true],
    ['mango-lassi', 'dish3', 9000, false],
  ];
  return (
    <div data-ui className="space-y-2">
      {rows.map(([img, key, paisa, on]) => (
        <Row key={key}>
          <Pic name={img} className="size-11 shrink-0 rounded-full border-2 border-surface" />
          <span className="min-w-0 flex-1 font-medium">
            {t(`marketing.preview.${key}`)}
            {!on && <span className="block text-caption text-danger">{t('marketing.tour.menu.soldOut')}</span>}
          </span>
          <PriceTag paisa={paisa} size="sm" />
          <SwitchPic on={on} />
        </Row>
      ))}
    </div>
  );
}

function ReportFragment() {
  const { t } = useTranslation();
  const bars = ['h-12', 'h-16', 'h-14', 'h-24', 'h-20', 'h-28', 'h-20'];
  const days = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'];
  return (
    <div data-ui className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl bg-surface p-3">
        <p className="type-meta">{t('marketing.tour.report.week')}</p>
        <div className="mt-3 flex items-end gap-2">
          {bars.map((h, i) => (
            <span key={days[i]} className="flex w-full flex-col items-center gap-1">
              <span className={cx('w-full rounded-md', h, i === 5 ? 'bg-primary' : 'bg-brand-soft-2')} />
              <span className="text-caption text-text-2">{t(`marketing.tour.report.${days[i]}`)}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <p className="type-meta">{t('marketing.tour.report.top')}</p>
        {[
          ['kacchi-biryani', 'dish1', 'x1'],
          ['fried-hilsa', 'dish2', 'x2'],
        ].map(([img, key, q]) => (
          <Row key={key}>
            <Pic name={img} className="size-10 shrink-0 rounded-full border-2 border-surface" />
            <span className="min-w-0 flex-1 font-medium">{t(`marketing.preview.${key}`)}</span>
            <Badge tone="brand">{t(`marketing.tour.report.${q}`)}</Badge>
          </Row>
        ))}
      </div>
    </div>
  );
}

function AuditFragment() {
  const { t } = useTranslation();
  const rows = [
    ['kacchi-biryani', 'manager', 'brand', 'marketing.features.audit.demo1'],
    ['fried-hilsa', 'owner', 'warning', 'marketing.features.audit.demo2'],
    ['morog-polao', 'manager', 'danger', 'marketing.tour.audit.a3'],
    ['mango-lassi', 'owner', 'neutral', 'marketing.tour.audit.a4'],
  ];
  return (
    <div data-ui className="space-y-2">
      {rows.map(([img, who, tone, label]) => (
        <Row key={label}>
          <Pic name={img} className="size-10 shrink-0 rounded-full border-2 border-surface" />
          <Avatar name={t(`roles.${who}`)} size="sm" />
          <Badge tone={tone}>{t(label)}</Badge>
        </Row>
      ))}
    </div>
  );
}

function StaffFragment() {
  const { t } = useTranslation();
  const rows = [
    ['waiter', 'info'],
    ['kitchen', 'warning'],
    ['cashier', 'teal'],
    ['manager', 'violet'],
  ];
  return (
    <div data-ui className="space-y-2">
      {rows.map(([role, tone]) => (
        <Row key={role}>
          <Avatar name={t(`marketing.tour.staff.${role}`)} size="sm" />
          <span className="min-w-0 flex-1 font-medium">{t(`marketing.tour.staff.${role}`)}</span>
          <Badge tone={tone}>{t(`roles.${role}`)}</Badge>
        </Row>
      ))}
    </div>
  );
}

function SettingsFragment() {
  const { t } = useTranslation();
  return (
    <div data-ui className="space-y-2">
      <Row>
        <span className="min-w-0 flex-1 font-medium">{t('marketing.tour.settings.vat')}</span>
        <Badge tone="neutral">5%</Badge>
      </Row>
      <Row>
        <span className="min-w-0 flex-1 font-medium">{t('marketing.tour.settings.service')}</span>
        <Badge tone="neutral">5%</Badge>
      </Row>
      <Row>
        <span className="min-w-0 flex-1 font-medium">{t('marketing.tour.settings.confirm')}</span>
        <SwitchPic on />
      </Row>
      <Row>
        <span className="min-w-0 flex-1 font-medium">{t('marketing.tour.settings.orders')}</span>
        <SwitchPic on />
      </Row>
    </div>
  );
}

// key, its 3D icon, the grid width on a wide screen, and the picture. Order: the guest and waiter, then the owner's side.
const TILES = [
  { key: 'dashboard', art: 'dashboard', span: 'lg:col-span-7', Art: DashboardFragment },
  { key: 'tracker', art: 'orders', span: 'lg:col-span-5', Art: TrackerFragment },
  { key: 'waiter', art: 'bell', span: 'lg:col-span-4', Art: WaiterFragment },
  { key: 'tables', art: 'qr', span: 'lg:col-span-4', Art: TablesFragment },
  { key: 'menu', art: 'menu', span: 'lg:col-span-4', Art: MenuFragment },
  { key: 'report', art: 'report', span: 'lg:col-span-7', Art: ReportFragment },
  { key: 'refund', art: 'refund', span: 'lg:col-span-5', Art: () => <Fragment k="refund" /> },
  { key: 'audit', art: 'audit', span: 'lg:col-span-4', Art: AuditFragment },
  { key: 'staff', art: 'staff', span: 'lg:col-span-4', Art: StaffFragment },
  { key: 'settings', art: 'settings', span: 'lg:col-span-4', Art: SettingsFragment },
];

/** Every screen of the product on one band: a bento of soft cards, each a true-size piece of a real screen with the sentence about it. */
export default function ScreenTour() {
  const { t } = useTranslation();
  return (
    <Section tone="alt" id="screens">
      <Heading title={t('marketing.tour.title')} subtitle={t('marketing.tour.subtitle')} />
      {/* Each card settles into place as the scroll brings it up (and un-settles when scrolling back), instead of a timed one-off entrance. */}
      <ul className="mt-12 grid gap-6 lg:grid-cols-12">
        {TILES.map(({ key, art, span, Art }) => (
          <ScrollReveal as="li" key={key} className={cx(SOFT_CARD, 'flex flex-col bg-bg', span)}>
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-soft">
                <Icon3D name={art} size="lg" />
              </span>
              <h3 className="min-w-0 flex-1 text-xl font-bold leading-normal text-text">{t(`marketing.tour.${key}.title`)}</h3>
            </div>
            <p className="mt-3 text-base text-text-2">{t(`marketing.tour.${key}.body`)}</p>
            <div aria-hidden="true" className="mt-5 flex-1 rounded-2xl bg-surface-2 p-3">
              <Art />
            </div>
          </ScrollReveal>
        ))}
      </ul>
    </Section>
  );
}
