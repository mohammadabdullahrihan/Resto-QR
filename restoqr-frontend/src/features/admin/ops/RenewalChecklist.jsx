import { useTranslation } from 'react-i18next';
import { Badge, cx, Money } from '../../../components/ui/index.js';
import { formatDay } from '../../../lib/format.js';
import { formatTaka } from '../../../lib/money.js';
import { daysUntil, isRenewable, outletState, packageSaving, quickIds, sameIds } from './payHelpers.js';

const QUICK = ['all', 'due', 'current'];
const TONE = { expired: 'danger', soon: 'warning', ok: 'neutral', never: 'neutral', suspended: 'neutral' };

/** The state chip of one location: red when past, yellow with 7 days or less, neutral otherwise (never paid and suspended say so). */
function StateChip({ outlet, now }) {
  const { t } = useTranslation();
  const state = outletState(outlet, now);
  const text =
    state === 'ok' || state === 'soon'
      ? t('ops.subscription.group.daysLeft', { count: Math.max(daysUntil(outlet.paidUntil, now), 0) })
      : t(`ops.subscription.group.state.${state}`);
  return (
    <Badge tone={TONE[state]} dot className="shrink-0 px-3 py-1 text-sm">
      {text}
    </Badge>
  );
}

/**
 * A10, group renewal (D76): which locations this payment renews. One checkbox row per location, three quick choices (all / only expired or
 * soon / only this one) and a line for the package price. `ticked` is the list of ids ticked; everything the owner changes goes out through `onChange(ids)`.
 */
export default function RenewalChecklist({ outlets, ticked, now, price, pkg, disabled = false, onChange }) {
  const { t } = useTranslation();

  function toggle(id) {
    onChange(ticked.includes(id) ? ticked.filter((x) => x !== id) : [...ticked, id]);
  }

  return (
    <fieldset className="min-w-0 space-y-3 rounded-2xl border border-border-soft bg-surface p-3 md:p-4" data-testid="renewal-checklist">
      <legend className="sr-only">{t('ops.subscription.group.title')}</legend>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="type-subheading text-text" aria-hidden="true">
          {t('ops.subscription.group.title')}
        </h3>
        <p className="text-sm text-text-2" role="status">
          {t('ops.subscription.group.picked', { count: ticked.length })}
        </p>
      </div>

      <div role="group" aria-label={t('ops.subscription.group.quickLabel')} className="flex flex-wrap gap-2">
        {QUICK.map((choice) => {
          const ids = quickIds(choice, outlets, now);
          const on = ids.length > 0 && sameIds(ids, ticked);
          return (
            <button
              key={choice}
              type="button"
              aria-pressed={on}
              disabled={disabled || ids.length === 0}
              onClick={() => onChange(ids)}
              className={cx(
                'inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-left text-base font-medium transition-ui active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50',
                on ? 'border-transparent bg-primary text-primary-text' : 'border-border bg-surface text-text hover:border-border-strong hover:bg-surface-2',
              )}
            >
              {t(`ops.subscription.group.quick.${choice}`)}
            </button>
          );
        })}
      </div>

      <ul aria-label={t('ops.subscription.group.listLabel')} className="divide-y divide-border-soft overflow-hidden rounded-xl border border-border-soft">
        {outlets.map((o) => {
          const renewable = isRenewable(o);
          return (
            <li key={o.id}>
              <label
                className={cx(
                  'flex min-h-14 items-center gap-3 px-3 py-3 transition-ui focus-within:bg-surface-2 focus-within:ring-2 focus-within:ring-inset focus-within:ring-focus md:px-4',
                  renewable && !disabled ? 'cursor-pointer hover:bg-surface-2' : 'cursor-not-allowed',
                )}
              >
                <input
                  type="checkbox"
                  className="size-6 shrink-0 accent-primary"
                  checked={renewable && ticked.includes(o.id)}
                  disabled={!renewable || disabled}
                  onChange={() => toggle(o.id)}
                />
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={cx('break-words font-medium', renewable ? 'text-text' : 'text-text-2')}>{o.name}</span>
                      {o.current && <Badge tone="brand" className="px-3 py-0.5 text-sm">{t('ops.subscription.group.current')}</Badge>}
                    </span>
                    {o.paidUntil && <span className="block text-sm text-text-2">{t('ops.subscription.group.until', { date: formatDay(o.paidUntil) })}</span>}
                  </span>
                  <StateChip outlet={o} now={now} />
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      {price.packageApplied ? (
        <p className="rounded-xl bg-brand-soft px-4 py-3 text-sm text-text" data-testid="package-on">
          {t('ops.subscription.group.packageOn', { percent: pkg.discountPercent })}
        </p>
      ) : (
        pkg && (
          <p className="text-sm text-text-2" data-testid="package-hint">
            {t('ops.subscription.group.packageHint', { percent: pkg.discountPercent, amount: formatTaka(packageSaving(pkg)) })}
          </p>
        )
      )}
      {price.count > 0 && (
        <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-base text-text">
          <span>{t('ops.subscription.group.total')}</span>
          <Money paisa={price.total} className="font-bold" />
        </p>
      )}
    </fieldset>
  );
}
