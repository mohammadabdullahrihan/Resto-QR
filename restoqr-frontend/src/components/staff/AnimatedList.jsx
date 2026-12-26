import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, DUR, EASE, m, STAGGER } from '../motion/index.js';

// A function (not the ref itself) so a row reads it once when it mounts: has this list already been on screen?
const Started = createContext(() => true);

/**
 * A list whose rows enter, leave and re-order smoothly. Rows are `ListItem`s with a stable `key` (the record id). Only a row that
 * is added or removed animates; a refetch or a timer tick that changes text inside a row does nothing, and a row that moves to
 * another place glides there (position only, so text is never stretched). The first rows of a list arrive one after another.
 * Exits are short and the rest of the list closes the gap afterwards.
 */
export function AnimatedList({ as: Tag = 'ul', className, children, ...rest }) {
  const started = useRef(false);
  const isStarted = useCallback(() => started.current, []);
  useEffect(() => {
    started.current = true;
  }, []);
  return (
    <Started.Provider value={isStarted}>
      <Tag className={className} {...rest}>
        <AnimatePresence>{children}</AnimatePresence>
      </Tag>
    </Started.Provider>
  );
}

/** One row. `index` only sets the stagger of the very first render of the list (capped); later arrivals appear at once. */
export function ListItem({ as = 'li', index = 0, className, children, ...rest }) {
  const Item = m[as] ?? m.div;
  const isStarted = useContext(Started);
  const [delay] = useState(() => (isStarted() ? 0 : Math.min(index, 6) * STAGGER));
  return (
    <Item
      layout="position"
      className={className}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { duration: DUR.slow, ease: EASE, delay } }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: DUR.fast } }}
      {...rest}
    >
      {children}
    </Item>
  );
}
