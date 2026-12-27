import { DUR, EASE, m } from '../../components/motion/index.js';

/** A message that fades in and settles 6 px down (an error banner, "link sent"). Reduced motion: fade only (MotionRoot). */
export default function Enter({ children, className }) {
  return (
    <m.div className={className} data-motion initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.base, ease: EASE }}>
      {children}
    </m.div>
  );
}
