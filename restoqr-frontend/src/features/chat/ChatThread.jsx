import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronUp, SendHorizontal } from 'lucide-react';
import { Badge, buttonClass, Chip, cx } from '../../components/ui/index.js';
import { m, SPRING, Stagger, StaggerItem } from '../../components/motion/index.js';
import { CONTACT } from '../marketing/site.js';
import { WhatsAppButton } from './ChatActions.jsx';
import { answerBlocks, CHIPS } from './chatFacts.js';
import { COUNTER_FROM, firstName, MESSAGE_MAX, MESSAGE_MIN } from './chatRules.js';

// The conversation (docs/02 H11): a polite live log, the quick questions, and the composer. Everything a visitor types is drawn as plain text
// (React escapes it; line breaks are kept with whitespace-pre-wrap), and so is everything the model answers: no markdown, no HTML.

const BUBBLE = 'w-fit max-w-full rounded-2xl px-4 py-3 text-base';
const ASSISTANT = cx(BUBBLE, 'mr-6 self-start rounded-tl-md bg-surface-2 text-text');
const USER = cx(BUBBLE, 'ml-8 self-end whitespace-pre-wrap break-words rounded-tr-md bg-primary text-primary-text');
const LINK = 'inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4';

/** The price card inside the price answer: the offer price large with the regular price struck through while an offer runs, else the regular price. */
function PriceCard({ price }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-border-soft bg-surface px-3 py-2">
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-2xl font-bold tabular-nums text-text">{price.now ?? price.regular}</span>
        {price.now && (
          <s className="text-base tabular-nums text-text-2" aria-label={t('marketing.offer.wasPrice', { price: price.regular })}>
            {price.regular}
          </s>
        )}
        {price.percent !== null && (
          <Badge tone="brand" className="self-center">
            {t('marketing.offer.pct', { percent: price.percent })}
          </Badge>
        )}
      </p>
      <p className="text-sm text-text-2">{t('marketing.pricing.per')}</p>
    </div>
  );
}

function Blocks({ blocks, onNavigate }) {
  return (
    <div className="space-y-2">
      {blocks.map((b, i) => {
        if (b.p) return <p key={i}>{b.p}</p>;
        if (b.price) return <PriceCard key={i} price={b.price} />;
        if (b.list) {
          const List = b.ordered ? 'ol' : 'ul';
          return (
            <List key={i} className={cx('space-y-1 pl-5', b.ordered ? 'list-decimal' : 'list-disc')}>
              {b.list.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </List>
          );
        }
        if (b.link) {
          return (
            <p key={i}>
              <Link to={b.link.to} onClick={onNavigate} className={LINK}>
                {b.link.label}
              </Link>
            </p>
          );
        }
        return null;
      })}
    </div>
  );
}

function Message({ message, name, offer, onNavigate }) {
  const { t } = useTranslation();
  if (message.role === 'user') {
    return (
      <m.div data-message data-motion className={cx(USER, 'origin-bottom-right')} initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={SPRING}>
        <span className="sr-only">{t('chat.thread.you')}: </span>
        {message.chip ? t(`chat.chips.${message.chip}`) : message.text}
      </m.div>
    );
  }
  let body;
  if (message.kind === 'greeting') {
    body = (
      <div className="space-y-2">
        <p>{t('chat.thread.greeting', { name: firstName(name) })}</p>
        {CONTACT && <p>{t('chat.thread.greetingHuman')}</p>}
      </div>
    );
  } else if (message.kind === 'chip') {
    body = <Blocks blocks={answerBlocks(message.chip, t, offer)} onNavigate={onNavigate} />;
  } else if (message.kind === 'fallback') {
    body = (
      <div className="space-y-2">
        <p>{t(CONTACT ? 'chat.thread.fallback' : 'chat.thread.fallbackNoContact')}</p>
        {CONTACT ? (
          <WhatsAppButton solid text={message.asked} className="w-full" />
        ) : (
          <p>
            <Link to="/contact" onClick={onNavigate} className={LINK}>
              {t('chat.thread.contactLink')}
            </Link>
          </p>
        )}
      </div>
    );
  } else {
    body = <p className="whitespace-pre-wrap break-words">{message.text}</p>;
  }
  return (
    <m.div data-message data-motion className={cx(ASSISTANT, 'origin-bottom-left')} initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={SPRING}>
      <span className="sr-only">{t('chat.thread.assistant')}: </span>
      {body}
    </m.div>
  );
}

/** Three softly fading dots while an answer is on its way. Reduced motion leaves them still. */
function Typing() {
  const { t } = useTranslation();
  return (
    <m.div data-motion className={cx(ASSISTANT, 'py-4')} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
      <span className="sr-only">{t('chat.thread.typing')}</span>
      <span aria-hidden="true" className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className="chat-dot block size-2 rounded-full bg-text-2" />
        ))}
      </span>
    </m.div>
  );
}

/** The quick questions as a wrapped row of pills. They are actions, not toggles. */
function ChipList({ id, busy, onPick, className }) {
  const { t } = useTranslation();
  return (
    <Stagger data-motion id={id} role="group" aria-label={t('chat.thread.chipsGroup')} inView={false} delay={0.1} gap={0.06} className={cx('flex flex-wrap gap-2', className)}>
      {CHIPS.map((chip) => (
        <StaggerItem data-motion as="span" key={chip} className="inline-flex">
          <Chip aria-pressed={undefined} disabled={busy} onClick={() => onPick(chip)}>
            {t(`chat.chips.${chip}`)}
          </Chip>
        </StaggerItem>
      ))}
    </Stagger>
  );
}

/** Once the talk has started the questions fold into one compact row that stays reachable above the composer. */
function Dock({ busy, onPick }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const toggle = useRef(null);
  return (
    <div className="border-t border-border-soft">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-4 text-sm font-medium text-text-2 transition-ui hover:bg-surface-2 hover:text-text"
      >
        {t('chat.thread.chipsLabel')}
        <ChevronUp aria-hidden="true" className={cx('size-4 transition-ui', open && 'rotate-180')} />
      </button>
      {open && (
        <ChipList
          id={listId}
          busy={busy}
          className="max-h-40 overflow-y-auto px-4 pb-3"
          onPick={(chip) => {
            setOpen(false);
            toggle.current?.focus();
            onPick(chip);
          }}
        />
      )}
    </div>
  );
}

function Composer({ busy, draft, onDraft, onSend }) {
  const { t } = useTranslation();
  const id = useId();
  const countId = useId();
  const canSend = !busy && draft.trim().length >= MESSAGE_MIN;
  const send = () => canSend && onSend(draft);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="border-t border-border-soft px-4 pb-3 pt-3"
    >
      <label htmlFor={id} className="sr-only">
        {t('chat.thread.input')}
      </label>
      <div className="flex items-end gap-2">
        <textarea
          id={id}
          rows={1}
          maxLength={MESSAGE_MAX}
          value={draft}
          placeholder={t('chat.thread.placeholder')}
          aria-describedby={draft.length >= COUNTER_FROM ? countId : undefined}
          data-autofocus
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter is a new line; Enter that confirms an input-method (Bangla phonetic, IME) word is left alone.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          className="chat-input block min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-border-strong bg-surface px-3 py-2 text-base text-text transition-ui placeholder:text-text-3 hover:border-text-2 focus:border-primary focus:outline-none focus:ring-4 focus:ring-focus/20"
        />
        <button type="submit" disabled={!canSend} aria-label={t('chat.thread.send')} className={buttonClass({ variant: 'primary', icon: true, className: 'shrink-0' })}>
          <SendHorizontal aria-hidden="true" className="size-5" />
        </button>
      </div>
      {draft.length >= COUNTER_FROM && (
        <p id={countId} className="mt-1 text-right text-sm tabular-nums text-text-2">
          {t('chat.thread.count', { count: draft.length })}
        </p>
      )}
    </form>
  );
}

export default function ChatThread({ chat, onNavigate }) {
  const { t } = useTranslation();
  const { messages, busy, draft, setDraft, session, liveOffer, pick, ask } = chat;
  const log = useRef(null);
  const started = messages.some((m) => m.role === 'user');

  // Before anything is asked the greeting and the questions show from the top. After that the newest message is in view; an answer taller
  // than the log opens at its first line instead, so the reader starts at the beginning of it.
  useEffect(() => {
    const el = log.current;
    if (!el) return;
    const last = [...el.querySelectorAll('[data-message]')].pop();
    if (!started) el.scrollTop = 0;
    else if (last && last.offsetHeight > el.clientHeight * 0.8) el.scrollTop = last.offsetTop - 16;
    else el.scrollTop = el.scrollHeight;
  }, [messages.length, busy, started]);

  const choose = (chip) => {
    pick(chip);
    log.current?.focus({ preventScroll: true }); // the pill that was pressed is about to leave the page; keep focus in the talk
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={log} role="log" aria-live="polite" aria-relevant="additions" aria-label={t('chat.thread.log')} tabIndex={0} className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        {messages.map((m) => (
          <Message key={m.id} message={m} name={session?.name ?? ''} offer={liveOffer} onNavigate={onNavigate} />
        ))}
        {busy && <Typing />}
        {!started && <ChipList busy={busy} onPick={choose} className="mt-1" />}
      </div>
      {started && <Dock busy={busy} onPick={pick} />}
      <Composer busy={busy} draft={draft} onDraft={setDraft} onSend={ask} />
    </div>
  );
}
