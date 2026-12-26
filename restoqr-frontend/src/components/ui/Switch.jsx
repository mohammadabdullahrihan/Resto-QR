import { useId } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx.js';

/**
 * The one on/off switch (role="switch"). The state is written out as a word (never colour or position alone)
 * and that word is part of the accessible name: "<label>, On". `label` is the visible name; pass `hint` for
 * helper text (described-by) and `layout="row"` for a full-width bordered row (settings screens), otherwise it
 * is a compact inline switch; `hideLabel` keeps the label for screen readers only (a table cell whose column
 * header already says what it is). The whole button (>= 44 px, 48 px in StaffLayout) is the hit area.
 * `onLabel` / `offLabel` default to common.on / common.off.
 */
export default function Switch({ checked, onChange, label, hint, hideLabel = false, onLabel, offLabel, disabled = false, busy = false, layout = 'inline', className }) {
  const { t } = useTranslation();
  const word = checked ? (onLabel ?? t('common.on')) : (offLabel ?? t('common.off'));
  const base = useId();
  const row = layout === 'row';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-busy={busy || undefined}
      aria-labelledby={`${base}-label ${base}-state`}
      aria-describedby={hint ? `${base}-hint` : undefined}
      disabled={disabled}
      onClick={() => !busy && onChange(!checked)}
      className={cx(
        'inline-flex min-h-11 staff:min-h-12 min-w-11 items-center gap-3 rounded-lg text-left disabled:cursor-not-allowed disabled:opacity-50',
        row ? 'w-full rounded-xl border border-border bg-surface px-3 py-2 transition-ui hover:bg-surface-2' : 'px-1',
        className,
      )}
    >
      <span className={cx('min-w-0', hideLabel && 'sr-only', row && 'flex-1')}>
        <span id={`${base}-label`} className="block text-base font-medium text-text">
          {label}
        </span>
        {hint && (
          <span id={`${base}-hint`} className="block text-sm text-text-2">
            {hint}
          </span>
        )}
      </span>
      <span id={`${base}-state`} className="min-w-8 text-sm font-medium text-text-2">
        {word}
      </span>
      <span aria-hidden="true" className={cx('flex h-8 w-12 shrink-0 items-center rounded-full border transition-ui', checked ? 'border-transparent bg-primary' : 'border-border-strong bg-surface-2')}>
        <span className={cx('flex size-6 items-center justify-center rounded-full elevate-sm motion-safe:transition-transform motion-safe:duration-fast', checked ? 'translate-x-5 bg-surface text-primary' : 'translate-x-1 bg-text-2')}>
          {checked && <Check className="size-4" />}
        </span>
      </span>
    </button>
  );
}
