import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../../../components/ui/index.js';

/** An on/off setting: label, hint, and the state in words as well as position (never colour alone). */
export default function Switch({ checked, onChange, label, hint, disabled = false }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`${id}-label`}
      aria-describedby={hint ? `${id}-hint` : undefined}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-12 w-full items-center gap-3 rounded-md border border-border-strong bg-surface px-3 py-2 text-left hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="min-w-0 flex-1">
        <span id={`${id}-label`} className="block text-base font-medium text-text">
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="block text-sm text-text-2">
            {hint}
          </span>
        )}
      </span>
      <span className="text-sm font-medium text-text-2">{checked ? t('ops.on') : t('ops.off')}</span>
      <span aria-hidden="true" className={cx('flex h-6 w-11 shrink-0 items-center rounded-full border border-border-strong px-1', checked ? 'bg-primary' : 'bg-surface-2')}>
        <span className={cx('size-4 rounded-full transition-transform duration-fast', checked ? 'translate-x-5 bg-primary-text' : 'translate-x-0 bg-border-strong')} />
      </span>
    </button>
  );
}
