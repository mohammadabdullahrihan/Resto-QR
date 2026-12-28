import { useRef } from 'react';
import { m, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';
import { SPRING } from './presets.js';

// Scroll-linked motion for the public site: things that follow the visitor's finger, not things that play once. Transform and opacity only.
// Framer Motion writes the values into the element from script (allowed by the CSP, same as Reveal); `data-motion` marks those elements so
// tests/home.test.jsx can prove no OTHER element carries a style attribute. People who asked their system for less motion get static pieces.

/** A thin bar across the top of the window that fills as the page is read. Decorative, so hidden from assistive technology. */
export function ScrollProgress() {
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, SPRING);
  const bar = { scaleX };
  if (reduce) return null;
  return <m.div data-motion aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-header h-1 origin-left bg-primary" style={bar} />;
}

/** Drifts a little against the scroll while it crosses the window: depth for pictures. `distance` is how far (px) it travels each way. */
export function Parallax({ distance = 32, className, children, ...rest }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [distance, -distance]);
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
