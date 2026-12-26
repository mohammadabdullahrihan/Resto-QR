import { Check } from 'lucide-react';
import { EASE, m, SPRING } from '../motion/index.js';

const RING = { initial: { scale: 0.6, opacity: 0.5 }, animate: { scale: 1.9, opacity: 0 }, transition: { duration: 0.9, ease: EASE, delay: 0.15 } };
const DOT = { initial: { scale: 0, opacity: 0 }, animate: { scale: 1, opacity: 1 }, transition: { ...SPRING, delay: 0.05 } };

/**
 * The "it worked" mark: a green disc that pops in and one soft ring that spreads out and fades. Decorative (the words next to it
 * say the same), so it is hidden from assistive tech. Reduced motion: the disc, still.
 */
export default function SuccessBurst({ className }) {
  return (
    <span aria-hidden="true" data-testid="success-burst" className={`relative flex size-16 shrink-0 items-center justify-center ${className ?? ''}`}>
      <m.span className="absolute inset-0 rounded-full bg-success" {...RING} />
      <m.span className="relative flex size-16 items-center justify-center rounded-full bg-success text-success-bg" {...DOT}>
        <Check className="size-8" strokeWidth={3} />
      </m.span>
    </span>
  );
}
