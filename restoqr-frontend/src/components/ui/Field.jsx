import { forwardRef, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ArrowBigUp, ChevronDown, Eye, EyeOff } from 'lucide-react';
import { cx } from './cx.js';

const CONTROL =
  'block w-full rounded-lg border border-border-strong bg-surface px-3 text-text transition-ui placeholder:text-text-3 hover:border-text-2 focus:border-primary focus:outline-none focus:ring-4 focus:ring-focus/20 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-text-3 disabled:shadow-none aria-invalid:border-danger aria-invalid:focus:ring-danger/20 read-only:border-transparent read-only:bg-transparent read-only:shadow-none';
const HEIGHT = { md: 'h-11 staff:h-12', lg: 'h-12' };

/**
 * Label above (never a placeholder-as-label), helper text, and an error with icon (03 §7.2).
 * `required` adds a visual " *" (hidden from screen readers, which get aria-required instead); show the
 * `common.requiredLegend` line once per form. Never type a literal " *" into a label.
 */
export function FieldShell({ id, label, hint, error, required = false, children }) {
  return (
    <div className="block">
      {label && (
        // The " *" sits beside the <label>, not inside it, so the control's accessible name stays the plain label.
        <div className="mb-1 type-label text-text">
          <label htmlFor={id}>{label}</label>
          {required && <span aria-hidden="true"> *</span>}
        </div>
      )}
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-text-2">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 flex items-start gap-1 text-sm text-danger">
          <AlertCircle aria-hidden="true" className="mt-1 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

const describe = (id, hint, error) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

/**
 * A text input. Extras: `icon` (a lucide component shown inside the field, on the left) and, for type="password", a show/hide button on the
 * right (so a typed password or PIN can be checked) and a Caps Lock warning below. The button is a real 44 px target and a toggle button
 * (aria-pressed, named "<label> show/hide").
 */
export const Input = forwardRef(function Input(
  { label, hint, error, required = false, size = 'md', className, id: idProp, icon: Icon, type, onKeyDown, onKeyUp, onBlur, ...rest },
  ref,
) {
  const { t } = useTranslation();
  const auto = useId();
  const id = idProp ?? auto;
  const isPassword = type === 'password';
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  const trackCaps = (e) => {
    if (isPassword && typeof e.getModifierState === 'function') setCaps(e.getModifierState('CapsLock'));
  };
  const what = label ?? '';
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required}>
      <div className="relative">
        {Icon && <Icon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-text-3" />}
        <input
          ref={ref}
          id={id}
          type={isPassword && shown ? 'text' : type}
          required={required || undefined}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describe(id, hint, error)}
          className={cx(CONTROL, HEIGHT[size], Icon && 'pl-10', isPassword && 'pr-14', className)}
          onKeyDown={(e) => {
            trackCaps(e);
            onKeyDown?.(e);
          }}
          onKeyUp={(e) => {
            trackCaps(e);
            onKeyUp?.(e);
          }}
          onBlur={(e) => {
            setCaps(false);
            onBlur?.(e);
          }}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={t(shown ? 'common.hideValue' : 'common.showValue', { label: what }).trim()}
            aria-pressed={shown}
            onClick={() => setShown((v) => !v)}
            className="absolute right-0.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-text-2 transition-ui hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus/20"
          >
            {shown ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
          </button>
        )}
      </div>
      {isPassword && caps && (
        <p role="status" className="mt-1 flex items-center gap-1 text-sm text-warning">
          <ArrowBigUp aria-hidden="true" className="size-4 shrink-0" />
          <span>{t('common.capsLock')}</span>
        </p>
      )}
    </FieldShell>
  );
});

export const Textarea = forwardRef(function Textarea({ label, hint, error, required = false, rows = 3, className, id: idProp, ...rest }, ref) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required}>
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        required={required || undefined}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describe(id, hint, error)}
        className={cx(CONTROL, 'py-2', className)}
        {...rest}
      />
    </FieldShell>
  );
});

export const Select = forwardRef(function Select({ label, hint, error, required = false, size = 'md', className, id: idProp, children, ...rest }, ref) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required}>
      <div className="relative">
        <select
          ref={ref}
          id={id}
          required={required || undefined}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describe(id, hint, error)}
          className={cx(CONTROL, HEIGHT[size], 'appearance-none pr-10', className)}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-text-2" />
      </div>
    </FieldShell>
  );
});
