import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast, useToastStore } from '../../components/ui/index.js';

const INLINE_UNDO_MS = 8000;

/**
 * Removing a line from an order draft, with undo and with focus that does not get lost:
 *  - after a removal focus moves to the stepper of the row that took its place (or the one above), else to
 *    `fallbackRef` (the list heading);
 *  - the undo is offered twice: the usual toast and an inline bar next to the list that stays for ~8 s;
 *  - undoing puts the line back at its old position and focuses its stepper.
 * Rows must carry `data-line-key={line.key}` inside `listRef`; the first enabled <button> in it is its stepper.
 */
export function useUndoRemove({ lines, setLines, nameOf, listRef, fallbackRef }) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(null); // { line, index, name }
  const focusKey = useRef(null); // a line key, or '' for "the heading", set until the next render applies it
  const timer = useRef(null);
  const toastId = useRef(null);

  const clearTimer = () => {
    clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clearTimer, []);

  // Runs after every render, but only does something right after a remove/undo asked for focus.
  useLayoutEffect(() => {
    if (focusKey.current === null) return;
    const key = focusKey.current;
    focusKey.current = null;
    const row = key ? listRef.current?.querySelector(`[data-line-key="${key}"]`) : null;
    (row?.querySelector('button:not([disabled])') ?? fallbackRef.current)?.focus();
  });

  const closeInline = useCallback(() => {
    clearTimer();
    setPending(null);
  }, []);

  const insertBack = useCallback(
    ({ line, index }) => {
      setLines((ls) => {
        const next = [...ls];
        next.splice(Math.min(index, next.length), 0, line);
        return next;
      });
      focusKey.current = line.key;
    },
    [setLines],
  );

  const remove = useCallback(
    (line, index) => {
      const name = nameOf(line);
      const neighbour = lines[index + 1] ?? lines[index - 1];
      focusKey.current = neighbour?.key ?? '';
      setLines((ls) => ls.filter((l) => l.key !== line.key));
      const entry = { line, index, name };
      const undo = () => {
        setPending((p) => (p === entry ? null : p)); // an older toast must not close the bar of a newer removal
        insertBack(entry);
      };
      toastId.current = toast.undo(t('waiter.review.removed', { name }), { label: t('common.undo'), onClick: undo });
      clearTimer();
      setPending(entry);
      timer.current = setTimeout(() => {
        timer.current = null;
        setPending(null);
        // The undo button just disappeared: do not leave keyboard focus on it.
        if (document.activeElement?.dataset?.undo !== undefined) fallbackRef.current?.focus();
      }, INLINE_UNDO_MS);
    },
    [lines, setLines, nameOf, t, insertBack, fallbackRef],
  );

  const undo = useCallback(() => {
    if (!pending) return;
    if (toastId.current) useToastStore.getState().dismiss(toastId.current);
    toastId.current = null;
    closeInline();
    insertBack(pending);
  }, [pending, closeInline, insertBack]);

  return { remove, pending, undo };
}
