import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * After a client-side navigation the link that was clicked is gone, so focus would fall back to the top of the document. Put it on the
 * screen's heading instead (screen readers read it, the next Tab goes into the form). A first load (`key === 'default'`) is left alone,
 * so a keyboard user still starts at the skip link and the home link.
 */
export default function useArrivalFocus(ref) {
  const { key } = useLocation();
  useEffect(() => {
    if (key !== 'default') ref.current?.focus({ preventScroll: true });
  }, [key, ref]);
}
