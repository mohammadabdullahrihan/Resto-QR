import { LazyMotion, MotionConfig, domMax } from 'framer-motion';
import { TWEEN } from './presets.js';

/**
 * Mount once at the top of every public, staff, admin and super screen tree (never in the customer's first load: the customer app
 * stays on CSS motion to keep its small first-load budget; scripts/check-bundle.mjs fails if framer-motion leaks there).
 *  - `LazyMotion` + `m.*` components keep the library small; `domMax` is needed for layout animations and shared `layoutId` moves.
 *  - `reducedMotion="user"`: people who asked their system for less motion get no travel or scaling, only fades.
 *  - one default transition, so a component that does not set its own still moves like the rest.
 */
export default function MotionRoot({ children }) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user" transition={TWEEN}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
