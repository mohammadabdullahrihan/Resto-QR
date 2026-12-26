import { DUR, EASE, m } from '../motion/index.js';

/** A block (a table, a chart, a form) that fades and rises a few pixels once when it appears. Its content is in the page from the start. */
export default function FadeIn({ as = 'div', delay = 0, y = 8, className, children, ...rest }) {
  const Tag = m[as] ?? m.div;
  return (
    <Tag className={className} initial={{ opacity: 0, y }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.slow, ease: EASE, delay }} {...rest}>
      {children}
    </Tag>
  );
}
