import { useEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'framer-motion';

/**
 * A number that counts to its new value instead of jumping. `format` turns the running value into the text shown (money, count, …),
 * so the screen's own formatter stays the only place that knows about paisa and Bangla digits. Reduced motion: it just shows the value.
 * The first render shows the final value at once (a crawler or a test sees the real number); only changes after that are animated.
 */
export default function AnimatedNumber({ value, format = String, duration = 0.7, className }) {
  const ref = useRef(null);
  const last = useRef(value);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (reduce || last.current === value) {
      el.textContent = format(value);
      last.current = value;
      return undefined;
    }
    const controls = animate(last.current, value, { duration, ease: [0.2, 0, 0, 1], onUpdate: (v) => { el.textContent = format(Math.round(v)); } });
    last.current = value;
    return () => controls.stop();
  }, [value, format, duration, reduce]);

  return (
    <span ref={ref} className={className}>
      {format(value)}
    </span>
  );
}
