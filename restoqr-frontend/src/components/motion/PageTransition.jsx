import { useEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'framer-motion';
import { useLocation } from 'react-router-dom';
import { DUR, EASE } from './presets.js';

/** Default screen identity: the first three path segments (`/admin/menu`), so moving inside one screen (a filter, a detail id) does not replay it. */
export const screenKey = (pathname) => pathname.split('/').slice(0, 3).join('/');

/**
 * Wrap a layout's <Outlet />: when the screen changes, its content fades and rises in again. It animates the SAME element and never
 * remounts it (a `key` would rebuild everything inside, including a nested layout's sidebar, and refetch its data), and there is no exit,
 * so navigating never waits. `routeKey(pathname)` decides what counts as "another screen" (a parent layout passes a shorter one so its
 * own nav is not replayed). Reduced motion: a fade only. The first render is never animated.
 */
export default function PageTransition({ children, className, routeKey = screenKey }) {
  const { pathname } = useLocation();
  const ref = useRef(null);
  const last = useRef(routeKey(pathname));
  const reduce = useReducedMotion();
  const key = routeKey(pathname);

  useEffect(() => {
    if (key === last.current) return undefined;
    last.current = key;
    const el = ref.current;
    if (!el) return undefined;
    const controls = animate(el, reduce ? { opacity: [0, 1] } : { opacity: [0, 1], y: [10, 0] }, { duration: DUR.base, ease: EASE });
    return () => controls.stop();
  }, [key, reduce]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
