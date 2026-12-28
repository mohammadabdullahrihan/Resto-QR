import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * The PDF of the manual is the browser's own print dialog on a print layout (docs/02 A12; no PDF library). While the dialog is open:
 *   · `printAt` is the moment of the download (the cover and the footer print it), and the print layout is on the page;
 *   · the document title is the suggested file name (`docTitle`), put back on `afterprint`.
 * It also reacts to the browser's own Print command (Ctrl/Cmd+P), so that prints the whole manual too, not just the visible part.
 * `print()` is what the button calls: it mounts the layout synchronously (flushSync), so window.print() finds it in the page.
 */
export function useGuidePrint(docTitle) {
  const [printAt, setPrintAt] = useState(null);
  const saved = useRef(null); // the title to put back (null: not printing)
  const title = useRef(docTitle);
  useEffect(() => {
    title.current = docTitle;
  }, [docTitle]);

  const begin = useCallback(() => {
    if (saved.current === null) {
      saved.current = document.title;
      document.title = title.current;
    }
    flushSync(() => setPrintAt((at) => at ?? new Date()));
  }, []);

  const end = useCallback(() => {
    if (saved.current !== null) {
      document.title = saved.current;
      saved.current = null;
    }
    setPrintAt(null);
  }, []);

  useEffect(() => {
    window.addEventListener('beforeprint', begin);
    window.addEventListener('afterprint', end);
    return () => {
      window.removeEventListener('beforeprint', begin);
      window.removeEventListener('afterprint', end);
      if (saved.current !== null) document.title = saved.current; // leaving the page mid-dialog: never leave the file name as the tab title
    };
  }, [begin, end]);

  const print = useCallback(() => {
    begin();
    window.print();
  }, [begin]);

  return { printAt, print };
}
