import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { cx } from '../ui/index.js';

/**
 * The way back on a detail, editor or session screen: always at the top-left, above the page title, a 48 px target with an arrow and
 * words (never an icon alone). `to` is a route that already exists; `children` says where it leads ("Back to menu").
 */
export default function BackLink({ to, children, className, ...rest }) {
  return (
    <Link
      to={to}
      className={cx(
        'mb-2 -ml-3 inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-base font-medium text-text-2 transition-ui hover:bg-surface-2 hover:text-text motion-safe:active:-translate-x-0.5',
        className,
      )}
      {...rest}
    >
      <ArrowLeft aria-hidden="true" className="size-5 shrink-0" />
      {children}
    </Link>
  );
}
