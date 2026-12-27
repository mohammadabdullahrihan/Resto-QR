import { useEffect } from 'react';

const SUFFIX = ' · RestoQR';

/** Sets document.title ("<title> · RestoQR") while a screen is mounted, for screens that draw their own heading instead of a PageHeader. */
export default function usePageTitle(title) {
  useEffect(() => {
    if (!title) return undefined;
    const previous = document.title;
    document.title = title + SUFFIX;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
