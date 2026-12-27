import { Loader2 } from 'lucide-react';
import { cx } from '../../components/ui/index.js';

/** The Google button: white, the four-colour G, the label beside it (Google's own button look, as its guidelines ask). */
export default function GoogleButton({ children, loading = false, disabled = false, onClick, className }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-lg border-2 border-surface bg-surface px-4 text-base font-medium text-text elevate-soft transition-lift hover:-translate-y-0.5 hover:elevate-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 motion-reduce:hover:translate-y-0',
        className,
      )}
    >
      {loading ? <Loader2 aria-hidden="true" className="size-5 animate-spin" /> : <img src="/brand/google-g.svg" alt="" width={20} height={20} className="size-5" />}
      {children}
    </button>
  );
}
