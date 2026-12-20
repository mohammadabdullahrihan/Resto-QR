import { Minus, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx.js';

/**
 * Quantity stepper (03 §7.6): 44px targets, tabular figures, value announced politely. With
 * `onRemove`, the minus button at the minimum becomes a trash button (the caller shows the undo toast).
 */
export default function Stepper({ value, onChange, min = 1, max = 20, onRemove, label, className }) {
  const { t } = useTranslation();
  const atMin = value <= min;
  const asRemove = atMin && onRemove;
  const btn = 'inline-flex size-11 staff:size-12 items-center justify-center rounded-lg border border-border-strong bg-surface text-text shadow-sm transition-ui hover:bg-surface-2 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <div className={cx('inline-flex items-center gap-2', className)} role="group" aria-label={label ?? t('common.quantity')}>
      <button
        type="button"
        className={btn}
        aria-label={asRemove ? t('common.remove') : t('common.decrease')}
        disabled={atMin && !onRemove}
        onClick={() => (asRemove ? onRemove() : onChange(value - 1))}
      >
        {asRemove ? <Trash2 aria-hidden="true" className="size-5" /> : <Minus aria-hidden="true" className="size-5" />}
      </button>
      <output aria-live="polite" className="min-w-10 text-center text-lg font-medium tabular-nums">
        {value}
      </output>
      <button type="button" className={btn} aria-label={t('common.increase')} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Plus aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
