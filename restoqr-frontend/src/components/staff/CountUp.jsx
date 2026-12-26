import { useLayoutEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'framer-motion';
import { EASE } from '../motion/index.js';

/**
 * A figure that counts up to its value when it first appears, and from the old value to a new one when the data changes. A refetch
 * that returns the same number does nothing (no flash on a socket tick). `format` must be a stable function (declared outside the
 * component) so a re-render never restarts the count. `step`: in-flight values are rounded to it (100 for money in paisa: whole taka). Reduced motion, a zero and a value that is not a finite number show the
 * value at once. The text is written to the DOM directly, so a re-render cannot interrupt the count.
 */
export default function CountUp({ value, format = String, duration = 0.8, step = 1, className }) {
  const ref = useRef(null);
  const shown = useRef(0); // what the screen shows right now (also while counting)
  const reduce = useReducedMotion();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const from = shown.current;
    if (reduce || from === value || !Number.isFinite(value)) {
      shown.current = value;
      el.textContent = format(value);
      return undefined;
    }
    el.textContent = format(from);
    const controls = animate(from, value, {
      duration,
      ease: EASE,
      onUpdate: (v) => {
        shown.current = Math.round(v / step) * step; // steps of `step` while counting (whole taka), the exact value at the end
        el.textContent = format(shown.current);
      },
      onComplete: () => {
        shown.current = value;
        el.textContent = format(value);
      },
    });
    return () => controls.stop();
  }, [value, format, duration, step, reduce]);

  return <span ref={ref} className={className} />;
}
