import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from './Button.jsx';
import { cx } from './cx.js';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const visible = (el) => {
  if (el.closest('[hidden],[inert]')) return false;
  const style = getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden';
};

/** Keep Tab inside `node`; if focus has drifted out (its element was removed, focus fell to <body>) pull it back in. */
function trapTab(e, node) {
  const items = [...node.querySelectorAll(FOCUSABLE)].filter(visible);
  if (!items.length) {
    e.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (!node.contains(active)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && (active === first || active === node)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

const EXIT_MS = 150;
const motionOk = () => window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches === true;

/**
 * Bottom sheet (phones) / centred dialog (variant="dialog"), 03 §7.7: scrim, role=dialog +
 * aria-modal + aria-labelledby, focus moves in and is trapped, Esc and the scrim ask to close,
 * focus returns to what opened it. With `dirty`, closing first asks "leave without saving?"; while that
 * prompt is open it owns focus (starts on Stay), Tab, and Esc (which only dismisses the prompt).
 * `exit` plays a short slide/fade out before `onClose` is called, when the person is fine with motion (off by default: only for
 * callers whose `onClose` always closes). With reduced motion, or without matchMedia, `onClose` is called at once.
 */
export default function Sheet({ open, onClose, title, children, footer, variant = 'sheet', dirty = false, exit = false, className }) {
  const { t } = useTranslation();
  const titleId = useId();
  const promptId = useId();
  const panel = useRef(null);
  const prompt = useRef(null);
  const stay = useRef(null);
  const leaveTimer = useRef(0);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const close = () => {
    if (leaving) return undefined;
    if (!exit || !motionOk()) return onClose();
    setLeaving(true);
    leaveTimer.current = setTimeout(() => {
      setLeaving(false);
      onClose();
    }, EXIT_MS);
  };
  const requestClose = () => (dirty ? setConfirmLeave(true) : close());
  // The key handler lives in an effect, so it reads the latest props and state through an Effect Event.
  const onKeyEvent = useEffectEvent((e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (confirmLeave) setConfirmLeave(false);
      else requestClose();
      return;
    }
    const node = confirmLeave ? prompt.current : panel.current;
    if (e.key === 'Tab' && node) trapTab(e, node);
  });

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const node = panel.current;
    (node?.querySelector('[data-autofocus]') ?? node?.querySelector(FOCUSABLE) ?? node)?.focus();

    const onKey = (e) => onKeyEvent(e);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
      clearTimeout(leaveTimer.current);
      if (previous instanceof HTMLElement) previous.focus();
      setConfirmLeave(false);
      setLeaving(false);
    };
  }, [open]);

  // The "leave without saving?" prompt takes focus on Stay; closing it hands focus back to where it was.
  useEffect(() => {
    if (!confirmLeave) return undefined;
    const before = document.activeElement;
    const dialog = panel.current;
    stay.current?.focus();
    return () => {
      if (before instanceof HTMLElement && dialog?.contains(before)) before.focus();
    };
  }, [confirmLeave]);

  if (!open) return null;

  const isSheet = variant === 'sheet';
  return createPortal(
    <div inert={leaving || undefined} className="fixed inset-0 z-scrim">
      <div className={cx('absolute inset-0 bg-overlay backdrop-blur-sm', leaving ? 'animate-fade-out' : 'animate-fade-in')} onClick={requestClose} aria-hidden="true" />
      <div className={cx('absolute inset-0 flex p-0', isSheet ? 'items-end justify-center' : 'items-center justify-center p-4')} onClick={(e) => e.target === e.currentTarget && requestClose()}>
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={cx(
            'relative z-modal flex max-h-sheet w-full flex-col border border-border-soft bg-surface text-text elevate-lg',
            isSheet ? 'max-w-lg rounded-t-3xl pb-safe' : 'max-w-md rounded-3xl',
            isSheet ? (leaving ? 'animate-sheet-out' : 'animate-sheet-in') : leaving ? 'animate-pop-out' : 'animate-pop-in',
            className,
          )}
        >
          {isSheet && <div aria-hidden="true" className="mx-auto mt-3 h-1 w-10 shrink-0 rounded-full bg-border" />}
          <div inert={confirmLeave || undefined} className="flex items-start gap-2 px-5 pt-5">
            <h2 id={titleId} className="flex-1 type-heading">
              {title}
            </h2>
            <Button variant="ghost" icon aria-label={t('common.close')} onClick={requestClose}>
              <X aria-hidden="true" className="size-5" />
            </Button>
          </div>
          <div inert={confirmLeave || undefined} className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
            {children}
          </div>
          {footer && (
            <div inert={confirmLeave || undefined} className="flex flex-wrap items-center justify-end gap-2 border-t border-border-soft px-5 py-4">
              {footer}
            </div>
          )}

          {confirmLeave && (
            <div
              ref={prompt}
              role="alertdialog"
              aria-modal="true"
              aria-label={t('common.unsavedTitle')}
              aria-describedby={promptId}
              className="absolute inset-0 z-modal flex items-center justify-center rounded-3xl bg-overlay p-4"
            >
              <div className="surface-raised w-full p-4">
                <p className="text-lg font-medium">{t('common.unsavedTitle')}</p>
                <p id={promptId} className="mt-1 text-text-2">
                  {t('common.unsavedBody')}
                </p>
                <div className="mt-4 flex justify-end gap-2">
                  <Button ref={stay} variant="secondary" onClick={() => setConfirmLeave(false)}>
                    {t('common.stay')}
                  </Button>
                  <Button variant="danger" onClick={close}>
                    {t('common.leave')}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** A yes/no question in a dialog. `tone="danger"` for destructive confirmations. */
export function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel, tone = 'primary', busy = false, onConfirm, onCancel }) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      variant="dialog"
      exit={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} data-autofocus>
            {cancelLabel ?? t('common.cancel')}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={busy} onClick={onConfirm}>
            {confirmLabel ?? t('common.confirm')}
          </Button>
        </>
      }
    >
      {body && <p className="text-text-2">{body}</p>}
    </Sheet>
  );
}
