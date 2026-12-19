import { forwardRef } from 'react';
import Spinner from './Spinner.jsx';
import { buttonClass } from './buttonClass.js';

/**
 * States per 03 §7.1: hover/active/focus come from the classes; `disabled` is a real disabled
 * button; `loading` keeps the label (so the width does not jump), shows a spinner, sets aria-busy
 * and ignores clicks while staying focusable. An icon-only button must pass `aria-label`.
 */
const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading = false, icon = false, type = 'button', className, children, onClick, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClass({ variant, size, icon, className })}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
});

export default Button;
