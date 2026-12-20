import { forwardRef, useId } from 'react';
import { AlertCircle, ChevronDown } from 'lucide-react';
import { cx } from './cx.js';

const CONTROL =
  'block w-full rounded-lg border border-border-strong bg-surface px-3 text-text shadow-sm transition-ui placeholder:text-text-3 hover:border-text-2 focus:border-primary focus:outline-none focus:ring-4 focus:ring-focus/20 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-text-3 disabled:shadow-none aria-invalid:border-danger aria-invalid:focus:ring-danger/20 read-only:border-transparent read-only:bg-transparent read-only:shadow-none';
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

export const Input = forwardRef(function Input({ label, hint, error, required = false, size = 'md', className, id: idProp, ...rest }, ref) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required}>
      <input
        ref={ref}
        id={id}
        required={required || undefined}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describe(id, hint, error)}
        className={cx(CONTROL, HEIGHT[size], className)}
        {...rest}
      />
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
