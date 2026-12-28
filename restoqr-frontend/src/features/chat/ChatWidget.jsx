import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import Area from '../../components/Area.jsx';
import { BrandMark } from '../../components/BrandLogo.jsx';
import { cx } from '../../components/ui/index.js';
import { AnimatePresence, m, SPRING, SPRING_SOFT, TWEEN } from '../../components/motion/index.js';
import ChatActions from './ChatActions.jsx';
import ChatMark from './ChatMark.jsx';
import ChatStart from './ChatStart.jsx';
import ChatThread from './ChatThread.jsx';
import { useChat } from './useChat.js';

// The site chat (docs/02 §4.0 H11, D79): a round button bottom-right and the panel it opens (a bottom sheet on phones, a 380 px card from 40rem).
// Loaded lazily by MarketingLayout after the page is idle, so no other bundle carries it. The panel is a dialog: focus moves in on open and back
// to the button on close, Tab stays inside, Esc closes. The conversation lives in useChat, above the panel, so closing never loses it.

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]';
const focusables = (node) => [...node.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.closest('[hidden],[inert],[aria-hidden="true"]'));

const isWide = () => window.matchMedia?.('(min-width: 40rem)').matches !== false;

// How the panel arrives and leaves: a card pops up out of the button's corner from 40rem, a sheet slides up from the bottom edge on a phone.
// Reduced motion (MotionConfig) keeps only the fade.
const panelMotion = (wide) =>
  wide
    ? { initial: { opacity: 0, y: 16, scale: 0.94 }, animate: { opacity: 1, y: 0, scale: 1, transition: SPRING_SOFT }, exit: { opacity: 0, y: 12, scale: 0.96, transition: TWEEN } }
    : { initial: { opacity: 0, y: '100%' }, animate: { opacity: 1, y: 0, transition: SPRING_SOFT }, exit: { opacity: 0, y: '100%', transition: TWEEN } };

function Chat({ hidden }) {
  const { t } = useTranslation();
  const chat = useChat();
  const [open, setOpen] = useState(false);
  const launcher = useRef(null);
  const panel = useRef(null);
  const wasOpen = useRef(false);
  const titleId = useId();
  const panelId = useId();
  const thread = Boolean(chat.session?.chatToken);

  const openPanel = () => {
    chat.markSeen();
    setOpen(true);
  };
  const closePanel = () => {
    chat.markSeen();
    setOpen(false);
  };
  const onEscape = useEffectEvent((e) => {
    if (e.key === 'Escape') closePanel();
  });

  // Focus goes into the panel when it opens (and again when the start form gives way to the conversation); on a phone it lands on the panel
  // itself so the keyboard does not pop up over the answer. Closing hands focus back to the button.
  useEffect(() => {
    if (!open) {
      if (wasOpen.current) launcher.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    const node = panel.current;
    (isWide() ? node?.querySelector('[data-autofocus]') : null)?.focus();
    if (!node?.contains(document.activeElement)) node?.focus();
  }, [open, thread]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => onEscape(e);
    document.addEventListener('keydown', onKey);
    // On a phone the sheet covers the page, so the page behind it does not scroll.
    const lock = !isWide();
    const overflow = document.body.style.overflow;
    if (lock) document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      if (lock) document.body.style.overflow = overflow;
    };
  }, [open]);

  const trap = (e) => {
    if (e.key !== 'Tab' || !panel.current) return;
    const items = focusables(panel.current);
    if (!items.length) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!panel.current.contains(active)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && (active === first || active === panel.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const unread = !open && chat.unseen;
  return (
    <>
      {(!hidden || open) && (
        <m.button
          data-motion
          ref={launcher}
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          whileTap={{ scale: 0.9 }}
          transition={SPRING}
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={t(open ? 'chat.launcher.close' : unread ? 'chat.launcher.openUnread' : 'chat.launcher.open')}
          onClick={open ? closePanel : openPanel}
          className={cx(
            'chat-launcher z-sticky flex size-12 items-center justify-center rounded-full border-2 border-surface bg-primary text-primary-text transition-colors elevate-lg hover:bg-primary-hover sm:size-14',
            open && 'max-sm:hidden',
          )}
        >
          <AnimatePresence mode="wait" initial={false}>
            <m.span
              data-motion
              key={open ? 'close' : 'open'}
              className="flex"
              initial={{ opacity: 0, rotate: open ? -90 : 90, scale: 0.6 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: open ? 90 : -90, scale: 0.6 }}
              transition={{ duration: 0.14 }}
            >
              {open ? <X aria-hidden="true" className="size-6" /> : <ChatMark className="size-7" />}
            </m.span>
          </AnimatePresence>
          {unread && <span aria-hidden="true" className="chat-unread absolute -right-1 -top-1 size-3.5 rounded-full bg-surface ring-2 ring-primary" />}
        </m.button>
      )}

      <AnimatePresence>
        {open && (
          <m.div
            key="scrim"
            data-motion
            aria-hidden="true"
            onClick={closePanel}
            className="fixed inset-0 z-scrim bg-overlay sm:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={TWEEN}
          />
        )}
        {open && (
          <m.div
            key="panel"
            data-motion
            {...panelMotion(isWide())}
            ref={panel}
            id={panelId}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            onKeyDown={trap}
            className={cx(
              'chat-panel z-modal flex flex-col overflow-hidden rounded-t-3xl border border-border-soft bg-surface pb-safe text-text elevate-lg focus:outline-none sm:rounded-3xl',
              thread && 'chat-panel-tall',
            )}
          >
            <header className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-text">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface">
                <BrandMark size="sm" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-lg font-bold leading-snug text-primary-text">
                  {t('chat.panel.title')}
                </h2>
                <p className="text-sm leading-snug text-primary-text">{t('chat.panel.subtitle')}</p>
              </div>
              <button
                type="button"
                aria-label={t('chat.panel.close')}
                onClick={closePanel}
                className="flex size-11 shrink-0 items-center justify-center rounded-lg text-primary-text transition-ui hover:bg-primary-hover focus-visible:outline-primary-text"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </header>

            {thread ? (
              <ChatThread chat={chat} onNavigate={closePanel} />
            ) : (
              <ChatStart initial={chat.session} expired={chat.expired} onStarted={chat.begin} onNavigate={closePanel} />
            )}
            <ChatActions text={chat.draft.trim() || chat.lastAsked} />
          </m.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** The chat button and panel. Its strings are the lazily loaded "chat" area; until they arrive nothing shows. */
export default function ChatWidget({ hidden = false }) {
  return (
    <Area name="chat">
      <Chat hidden={hidden} />
    </Area>
  );
}
