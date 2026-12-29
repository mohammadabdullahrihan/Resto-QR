import { useRef, useState } from 'react';
import { m, useInView, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';
import { RISE, SPRING } from './presets.js';

// Scroll-linked motion for the public site: things that follow the visitor's finger, not things that play once. Transform and opacity only.
// Framer Motion writes the values into the element from script (allowed by the CSP, same as Reveal); `data-motion` marks those elements so
// tests/home.test.jsx can prove no OTHER element carries a style attribute. People who asked their system for less motion get static pieces.
//
// The grammar (D91): text and cards arrive with Reveal (once) or ScrollReveal (tied to the scroll, so scrolling back undoes it); a track that
// shows progress (the order's journey, the pinned stages) is filled by the scroll itself; only photographs drift (Parallax), and on a phone
// they drift half as far. Nothing here ever hides content for good: the resting state of every piece is the finished state.

/** True on a phone-width screen. Read once at mount: a window that is resized later keeps the first answer, which is fine for drift distances. */
function useCompact() {
  const [compact] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches);
  return compact;
}

/** A thin bar across the top of the window that fills as the page is read. Decorative, so hidden from assistive technology. */
export function ScrollProgress() {
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, SPRING);
  const bar = { scaleX };
  if (reduce) return null;
  return <m.div data-motion aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-header h-1 origin-left bg-primary" style={bar} />;
}

/** Drifts a little against the scroll while it crosses the window: depth for pictures. `distance` is how far (px) it travels each way (halved on a phone). */
export function Parallax({ distance = 32, className, children, ...rest }) {
  const reduce = useReducedMotion();
  const compact = useCompact();
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const reach = compact ? distance / 2 : distance;
  const y = useTransform(scrollYProgress, [0, 1], [reach, -reach]);
  const drift = { y };
  if (reduce) {
    return (
      <div className={className} {...rest}>
        {children}
      </div>
    );
  }
  return (
    <m.div data-motion ref={ref} className={className} style={drift} {...rest}>
      {children}
    </m.div>
  );
}

/** Grows from a little smaller and paler to full size as it comes up the window, finishing when it reaches the middle of the screen. */
export function ScrollGrow({ from = 0.94, className, children, ...rest }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'center center'] });
  const scale = useTransform(scrollYProgress, [0, 1], [from, 1]);
  const opacity = useTransform(scrollYProgress, [0, 0.6], [0.55, 1]);
  const grow = { scale, opacity };
  if (reduce) {
    return (
      <div className={className} {...rest}>
        {children}
      </div>
    );
  }
  return (
    <m.div data-motion ref={ref} className={className} style={grow} {...rest}>
      {children}
    </m.div>
  );
}

/**
 * A card that settles into place while it enters from the bottom edge, and un-settles if the visitor scrolls back: it rises RISE px and fills in from
 * 70 % to full (no scaling: it would resample thin Bangla matras while the page moves), all finished by the time its top edge reaches 70 % of the window, so it is fully readable
 * before it is in the middle of the screen. Use it where Reveal (a one-off, time-based entrance) would feel pasted on, e.g. a grid of cards.
 */
export function ScrollReveal({ as = 'div', className, children, ...rest }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 98%', 'start 70%'] });
  const y = useTransform(scrollYProgress, [0, 1], [RISE, 0]);
  const opacity = useTransform(scrollYProgress, [0, 1], [0.7, 1]);
  const settle = { y, opacity };
  const Tag = m[as] ?? m.div;
  if (reduce) {
    const Plain = as;
    return (
      <Plain className={className} {...rest}>
        {children}
      </Plain>
    );
  }
  return (
    <Tag data-motion ref={ref} className={className} style={settle} {...rest}>
      {children}
    </Tag>
  );
}

/**
 * The hero's exit: while the section scrolls off the top, whatever is inside eases back (shrinks to 97 %, nothing else: no travel, no dimming), so
 * it recedes as the next section arrives. At the top of the page it is exactly at rest, and on a phone it is a plain box.
 */
export function ScrollDepth({ className, children, ...rest }) {
  const reduce = useReducedMotion();
  const compact = useCompact();
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.97]);
  const ease = { scale };
  if (reduce || compact) {
    return (
      <div className={className} {...rest}>
        {children}
      </div>
    );
  }
  return (
    <m.div data-motion ref={ref} className={className} style={ease} {...rest}>
      {children}
    </m.div>
  );
}

/**
 * A line that is drawn by the scroll: `scaleX` (or `scaleY`) goes 0 -> 1 across the part of `target` between its `offset` edges. The caller puts it
 * inside a track; `progress` can also be shared with other pieces through `useScrollProgress`.
 */
export function useScrollProgress(target, offset = ['start 75%', 'end 55%']) {
  const { scrollYProgress } = useScroll({ target, offset });
  return useSpring(scrollYProgress, { stiffness: 220, damping: 32, mass: 0.6 });
}

/** One segment of a progress track (a bar that fills from `from` to `to` of the shared progress value). Decorative. */
export function ProgressFill({ progress, from = 0, to = 1, axis = 'x', className }) {
  const reduce = useReducedMotion();
  const fill = useTransform(progress, [from, to], [0, 1], { clamp: true });
  const style = axis === 'y' ? { scaleY: fill } : { scaleX: fill };
  if (reduce) return <span aria-hidden="true" className={className} />;
  return <m.span data-motion aria-hidden="true" className={className} style={style} />;
}

/** A node on a progress track: it wakes up (grows from 70 % and fills in) when the shared progress reaches `at`. */
export function ProgressNode({ progress, at = 0, className, children }) {
  const reduce = useReducedMotion();
  const scale = useTransform(progress, [Math.max(at - 0.08, 0), at], [0.7, 1], { clamp: true });
  const opacity = useTransform(progress, [Math.max(at - 0.08, 0), at], [0.4, 1], { clamp: true });
  const wake = { scale, opacity };
  if (reduce) return <span className={className}>{children}</span>;
  return (
    <m.span data-motion className={className} style={wake}>
      {children}
    </m.span>
  );
}

/** True while `ref`'s element is on screen; used to stop endless animations (the hero's floating pieces) when nobody can see them. */
export function useOnScreen(ref) {
  return useInView(ref, { margin: '120px 0px' });
}
