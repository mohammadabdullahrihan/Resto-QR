import { cx } from '../../../components/ui/index.js';

/**
 * On/off switch (role="switch"). The whole 48 px button is the hit area; the state is also written out
 * (`onLabel` / `offLabel`), never colour alone. `name` is what a screen reader announces.
 */
export default function Switch({ checked, onChange, name, onLabel, offLabel, disabled = false, busy = false, className }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-busy={busy || undefined}
      disabled={disabled}
      onClick={() => !busy && onChange(!checked)}
      className={cx('inline-flex min-h-12 min-w-12 items-center gap-2 rounded-md px-1 disabled:cursor-not-allowed disabled:opacity-50', className)}
    >
      <span className="sr-only">{name}</span>
      <span aria-hidden="true" className={cx('flex h-8 w-12 shrink-0 items-center rounded-full border border-border-strong', checked ? 'bg-primary' : 'bg-surface-2')}>
        <span className={cx('size-6 rounded-full motion-safe:transition-transform', checked ? 'translate-x-5 bg-primary-text' : 'translate-x-1 bg-text-2')} />
      </span>
      <span aria-hidden="true" className="min-w-8 text-sm font-medium text-text">
        {checked ? onLabel : offLabel}
      </span>
    </button>
  );
}
