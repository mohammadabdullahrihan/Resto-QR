import { m } from 'framer-motion';
import { DUR, EASE, RISE, STAGGER } from './presets.js';

const item = { hidden: { opacity: 0, y: RISE }, shown: { opacity: 1, y: 0, transition: { duration: DUR.slow, ease: EASE } } };

/** Fades and rises into place once, when it scrolls into view. `delay` (s) staggers neighbours by hand. */
export function Reveal({ as = 'div', delay = 0, y = RISE, amount = 0.25, className, children, ...rest }) {
  const Tag = m[as] ?? m.div;
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount }}
      transition={{ duration: DUR.slow, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** A group whose `StaggerItem` children arrive one after another. Plays once, on first view (or on mount with `inView={false}`). */
export function Stagger({ as = 'div', gap = STAGGER, delay = 0, inView = true, amount = 0.2, className, children, ...rest }) {
  const Tag = m[as] ?? m.div;
  const variants = { hidden: {}, shown: { transition: { staggerChildren: gap, delayChildren: delay } } };
  const trigger = inView ? { whileInView: 'shown', viewport: { once: true, amount } } : { animate: 'shown' };
  return (
    <Tag className={className} variants={variants} initial="hidden" {...trigger} {...rest}>
      {children}
    </Tag>
  );
}

export function StaggerItem({ as = 'div', className, children, ...rest }) {
  const Tag = m[as] ?? m.div;
  return (
    <Tag className={className} variants={item} {...rest}>
      {children}
    </Tag>
  );
}
