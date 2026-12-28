import Icon3D from '../../components/ui/Icon3D.jsx';
import { m, useReducedMotion, SPRING_SOFT } from '../../components/motion/index.js';

// The picture for the two-factor screens: the 3D shield on its soft round backdrop, a small lock that pops in beside it, and a quiet pulse ring.
// Everything moves with transform and opacity only; under "reduce motion" the pieces appear in place and nothing loops.
// `shake` (a counter): bump it after a wrong code and the shield rocks once, so the failure is felt as well as read.
export default function ShieldHero({ shake = 0 }) {
  const still = useReducedMotion();
  const loop = (travel, seconds, delay = 0) => (still ? {} : { animate: { y: [0, -travel, 0] }, transition: { duration: seconds, delay, ease: 'easeInOut', repeat: Infinity } });
  return (
    <span aria-hidden="true" className="relative inline-flex size-40 items-center justify-center print:hidden">
      <m.span className="absolute inset-0 rounded-full bg-brand-soft" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING_SOFT} />
      {!still && (
        <m.span
          className="absolute inset-2 rounded-full bg-brand-soft-2"
          initial={{ scale: 0.9, opacity: 0.7 }}
          animate={{ scale: [0.9, 1.12], opacity: [0.7, 0] }}
          transition={{ duration: 2.6, ease: 'easeOut', repeat: Infinity }}
        />
      )}
      <span className="absolute inset-x-6 -bottom-1 h-2 rounded-full bg-brand-soft-2" />
      <m.span className="relative" initial={{ scale: 0.5, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={SPRING_SOFT}>
        <m.span key={shake} className="block" animate={shake ? { x: [0, -9, 9, -6, 6, 0] } : undefined} transition={{ duration: 0.45 }}>
          <m.span className="block" {...loop(5, 4.2)}>
            <Icon3D name="shield" size="hero" />
          </m.span>
        </m.span>
      </m.span>
      <m.span
        className="absolute -right-1 bottom-3"
        initial={{ scale: 0, opacity: 0, rotate: -20 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={{ ...SPRING_SOFT, delay: 0.35 }}
      >
        <m.span className="block" {...loop(4, 3.4, 0.6)}>
          <Icon3D name="lock" size="xl" />
        </m.span>
      </m.span>
    </span>
  );
}
