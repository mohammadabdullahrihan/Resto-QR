import { forwardRef, useId } from 'react';
import { AlertCircle, ChevronDown } from 'lucide-react';
import { cx } from './cx.js';

const CONTROL =
  'block w-full rounded-md border border-border-strong bg-surface px-3 text-text placeholder:text-text-3 focus:border-primary focus:outline-none focus:ring-2 focus:ring-focus/25 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-text-3 aria-invalid:border-danger read-only:border-transparent read-only:bg-transparent';
const HEIGHT = { md: 'h-11', lg: 'h-12' };

/** Label above (never a placeholder-as-label), helper text, and an error with icon (03 §7.2). */
export function FieldShell({ id, label, hint, error, children }) {
  return (
    <div className="block">
      {label && (
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-text">
          {label}
        </label>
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

export const Input = forwardRef(function Input({ label, hint, error, size = 'md', className, id: idProp, ...rest }, ref) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describe(id, hint, error)}
        className={cx(CONTROL, HEIGHT[size], className)}
        {...rest}
      />
    </FieldShell>
  );
});

export const Textarea = forwardRef(function Textarea({ label, hint, error, rows = 3, className, id: idProp, ...rest }, ref) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describe(id, hint, error)}
        className={cx(CONTROL, 'py-2', className)}
        {...rest}
      />
    </FieldShell>
  );
});

export const Select = forwardRef(function Select({ label, hint, error, size = 'md', className, id: idProp, children, ...rest }, ref) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <div className="relative">
        <select
          ref={ref}
          id={id}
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
