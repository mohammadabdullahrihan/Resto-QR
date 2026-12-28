import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Lightbulb } from 'lucide-react';
import { buttonClass, cx, Icon3D } from '../../../components/ui/index.js';
import { formatTaka } from '../../../lib/money.js';
import Rich from './Rich.jsx';

// The manual's blocks (docs/02 A12). One section = { id, title, lead, blocks }; a block is an object with ONE key that says what it is:
//   p, h, steps[], list[], tip, warn, soon, fix{q,a}, prices, tiers, ifOffer, ifNoOffer
// The same components draw the screen and the printed PDF; the print rules in index.css (`.guide-print …`) restyle them for paper.

const BODY = 'guide-p mt-4 text-base text-text md:text-lg';

function Callout({ kind, label, icon: Icon, children }) {
  const tone = {
    tip: 'border-brand-edge bg-brand-soft',
    warn: 'border-warning/30 bg-warning-bg',
    soon: 'border-dashed border-border-strong bg-surface',
  }[kind];
  return (
    <aside className={cx('guide-callout mt-5 rounded-2xl border p-4', tone)}>
      <p className="flex items-center gap-2 text-base font-bold text-text">
        {Icon && <Icon aria-hidden="true" className={cx('size-5 shrink-0', kind === 'warn' ? 'text-warning' : 'text-brand-soft-fg')} />}
        {kind === 'soon' ? <span className="rounded-full bg-surface-2 px-3 text-sm font-medium text-text">{label}</span> : label}
      </p>
      <p className="mt-1 text-base text-text md:text-lg">{children}</p>
    </aside>
  );
}

function Row({ label, amount, note }) {
  return (
    <div className="guide-fact flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
      <dt className="text-base font-medium text-text">{label}</dt>
      <dd className="text-xl font-bold tabular-nums text-text">{amount}</dd>
      {note && <dd className="w-full text-sm text-text-2">{note}</dd>}
    </div>
  );
}

function Facts({ caption, children, asOf }) {
  return (
    <figure className="guide-facts mt-5">
      <figcaption className="mb-2 type-label text-text">{caption}</figcaption>
      <dl className="divide-y divide-border-soft rounded-2xl border border-border-soft bg-surface">{children}</dl>
      {asOf && <p className="mt-2 text-sm text-text-2">{asOf}</p>}
    </figure>
  );
}

/** The live price list: every figure is read from the offer endpoint or the pricing constants, never typed into a sentence. */
function PriceList({ caption, prices, asOf }) {
  const { t } = useTranslation();
  const { offer, vars } = prices;
  return (
    <Facts caption={caption} asOf={t('guide.price.asOf', { when: asOf })}>
      <Row
        label={t('guide.price.monthly.label')}
        note={t('guide.price.monthly.note', vars)}
        amount={
          <>
            {offer && (
              <s aria-label={t('guide.price.was', { price: vars.regular })} className="mr-2 text-base font-normal text-text-2">
                {vars.regular}
              </s>
            )}
            {vars.fee}
          </>
        }
      />
      <Row label={t('guide.price.setup.label')} amount={vars.setup} note={t('guide.price.setup.note')} />
      <Row label={t('guide.price.outlet.label')} amount={`+${vars.outlet}`} note={t('guide.price.outlet.note', vars)} />
      <Row label={t('guide.price.perOutlet.label')} amount={<span className="text-base font-medium">{t('guide.price.perOutlet.amount')}</span>} note={t('guide.price.perOutlet.note')} />
      <Row label={t('guide.price.commission')} amount={t('guide.price.none')} note={t('guide.price.commissionNote')} />
    </Facts>
  );
}

/** The package tiers, from GROUP_DISCOUNT_TIERS and groupMonthlyPaisa (lib/pricing.js), with an example at the live fee. */
function TierList({ caption, prices }) {
  const { t } = useTranslation();
  return (
    <Facts caption={caption}>
      {prices.rows.map((r) => (
        <Row
          key={r.key}
          label={r.to ? t('guide.tiers.range', { from: r.from, to: r.to }) : t('guide.tiers.rangeOpen', { from: r.from })}
          amount={t('guide.tiers.discount', { percent: r.percent })}
          note={t('guide.tiers.example', { count: r.count, total: formatTaka(r.total), plain: formatTaka(r.plain) })}
        />
      ))}
    </Facts>
  );
}

export function Block({ block, prices, asOf }) {
  const { t } = useTranslation();
  const [kind] = Object.keys(block);
  const value = block[kind];
  switch (kind) {
    case 'p':
      return (
        <p className={BODY}>
          <Rich>{value}</Rich>
        </p>
      );
    case 'h':
      return <h3 className="guide-h3 mt-8 type-heading text-text">{value}</h3>;
    case 'steps':
      return (
        <ol className="guide-steps mt-4 space-y-3">
          {value.map((text, i) => (
            <li key={text} className="guide-step flex gap-3">
              <span aria-hidden="true" className="guide-num mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold tabular-nums text-brand-soft-fg">
                {i + 1}
              </span>
              <span className="min-w-0 text-base text-text md:text-lg">
                <Rich>{text}</Rich>
              </span>
            </li>
          ))}
        </ol>
      );
    case 'list':
      return (
        <ul className="guide-list mt-4 list-disc space-y-3 pl-6 text-base text-text marker:text-primary md:text-lg">
          {value.map((text) => (
            <li key={text} className="pl-1">
              <Rich>{text}</Rich>
            </li>
          ))}
        </ul>
      );
    case 'tip':
      return (
        <Callout kind="tip" label={t('guide.labels.tip')} icon={Lightbulb}>
          <Rich>{value}</Rich>
        </Callout>
      );
    case 'warn':
      return (
        <Callout kind="warn" label={t('guide.labels.warn')} icon={AlertTriangle}>
          <Rich>{value}</Rich>
        </Callout>
      );
    case 'soon':
      return (
        <Callout kind="soon" label={t('guide.labels.soon')}>
          <Rich>{value}</Rich>
        </Callout>
      );
    case 'fix':
      return (
        <div className="guide-fix mt-4 rounded-2xl border border-border-soft bg-surface p-4">
          <p className="text-base font-medium text-text md:text-lg">{value.q}</p>
          <p className="mt-1 text-base text-text-2 md:text-lg">
            <Rich>{value.a}</Rich>
          </p>
        </div>
      );
    case 'prices':
      return <PriceList caption={value} prices={prices} asOf={asOf} />;
    case 'tiers':
      return <TierList caption={value} prices={prices} />;
    case 'ifOffer':
      return prices.offer ? (
        <p className={BODY}>
          <Rich>{value}</Rich>
        </p>
      ) : null;
    case 'ifNoOffer':
      return prices.offer ? null : (
        <p className={BODY}>
          <Rich>{value}</Rich>
        </p>
      );
    default:
      return null;
  }
}

/** Where to do each topic: the admin page and its sidebar name (`adminNav.<name>`); owner-only pages are not offered to a manager. */
export const SECTION_PAGES = {
  menu: { to: '/admin/menu', name: 'menu' },
  tables: { to: '/admin/tables', name: 'tables' },
  staff: { to: '/admin/staff', name: 'staff', ownerOnly: true },
  refunds: { to: '/admin/refunds', name: 'refunds' },
  reports: { to: '/admin/reports', name: 'reports' },
  settings: { to: '/admin/settings', name: 'settings', ownerOnly: true },
  outlets: { to: '/admin/outlets', name: 'outlets', ownerOnly: true },
  subscription: { to: '/admin/subscription', name: 'subscription', ownerOnly: true },
};

/** One 3D picture per topic (the manual's cards on screen; the printed manual has none). */
const SECTION_ICONS = {
  start: 'rocket',
  roles: 'staff',
  menu: 'menu',
  tables: 'qr',
  staff: 'lock',
  order: 'basket',
  waiter: 'bell',
  kitchen: 'kitchen',
  cashier: 'cashier',
  refunds: 'refund',
  reports: 'report',
  settings: 'settings',
  outlets: 'plate',
  subscription: 'card',
  offline: 'time',
  trouble: 'warning',
  contact: 'inquiries',
};

export function GuideSection({ section, index, prices, asOf, role, print = false }) {
  const { t } = useTranslation();
  const page = SECTION_PAGES[section.id];
  const open = page && (!page.ownerOnly || role === 'owner');
  const id = `guide-${section.id}`;
  return (
    <section
      id={id}
      aria-labelledby={`${id}-h`}
      className={cx('guide-sec scroll-mt-24', print ? 'py-8' : 'surface-card p-5 md:p-8', print && index > 0 && 'border-t border-border-soft', !print && index > 0 && 'mt-6')}
    >
      <div className={cx(!print && 'flex items-center gap-4')}>
        {!print && <Icon3D name={SECTION_ICONS[section.id] ?? 'menu'} size="xl" />}
        <h2 id={`${id}-h`} className="guide-h2 min-w-0 text-2xl font-bold leading-normal text-text">
          <span className="guide-h2-num hidden">{index + 1}</span>
          {section.title}
        </h2>
      </div>
      <p className="guide-lead mt-2 text-lg text-text-2">{section.lead}</p>
      {section.blocks.map((block, i) => (
        // The block list is fixed text in the locale file: it never reorders, so the position is a stable key.
        <Block key={`${id}-${i}`} block={block} prices={prices} asOf={asOf} />
      ))}
      {open && !print && (
        <p className="guide-go mt-6">
          <Link to={page.to} className={buttonClass({ variant: 'soft' })}>
            {t('guide.page.open', { name: t(`adminNav.${page.name}`) })}
          </Link>
        </p>
      )}
    </section>
  );
}
