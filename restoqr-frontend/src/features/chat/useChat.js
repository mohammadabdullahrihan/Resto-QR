import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNow } from '../../lib/useNow.js';
import { usePublicOffer } from '../offer/offerApi.js';
import { loadSession, saveSession, sendMessage } from './chatApi.js';
import { answerBlocks, plainOf } from './chatFacts.js';
import { HISTORY_TURNS, MESSAGE_MAX, MESSAGE_MIN } from './chatRules.js';

// The conversation's state, kept above the panel so closing it (or the start form coming back) never loses what was said.
// A message is { id, role: 'user' | 'assistant', kind, ... }:
//   user      { text }            a typed question          |  { chip }  a quick question (its words are looked up when drawn)
//   assistant { kind: 'greeting' } | { kind: 'chip', chip, plain } | { kind: 'reply', text } | { kind: 'fallback', asked }
// Nothing here is kept in storage except the visitor's name, phone and chat token (sessionStorage, chatApi.js).

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const CHIP_DELAY_MS = 400; // a chip's answer waits 400-700 ms with the typing dots, so it reads as an answer and not a flash; none with reduced motion
const CHIP_JITTER_MS = 300;

let counter = 0;
const nextId = () => `m${(counter += 1)}`;
const GREETING = () => ({ id: nextId(), role: 'assistant', kind: 'greeting' });

export function useChat() {
  const { t, i18n } = useTranslation();
  const { offer, offsetMs } = usePublicOffer();
  // An offer that ended while the page stayed open is not quoted.
  const now = useNow(60_000);
  const liveOffer = offer && Date.parse(offer.endsAt) > now + offsetMs ? offer : null;

  const [session, setSession] = useState(loadSession); // { name, phone, chatToken | null } | null
  const [messages, setMessages] = useState(() => (loadSession()?.chatToken ? [GREETING()] : []));
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [lastAsked, setLastAsked] = useState('');
  const [expired, setExpired] = useState(false);
  const [seen, setSeen] = useState(() => (loadSession()?.chatToken ? 1 : 0)); // how many messages the visitor has had in view
  const abort = useRef(null);
  const timer = useRef(0);

  useEffect(
    () => () => {
      abort.current?.abort();
      clearTimeout(timer.current);
    },
    [],
  );

  const push = useCallback((message) => setMessages((all) => [...all, { id: nextId(), ...message }]), []);
  const lang = i18n.language === 'en' ? 'en' : 'bn';

  /** The last six messages the model may use as context: typed questions, its replies and the fixed answers. Never the greeting or an error. */
  const historyOf = (all) =>
    all
      .filter((m) => m.kind !== 'greeting' && m.kind !== 'fallback')
      .slice(-HISTORY_TURNS)
      .map((m) => ({ role: m.role, text: (m.role === 'user' ? (m.chip ? t(`chat.chips.${m.chip}`) : m.text) : m.kind === 'chip' ? m.plain : m.text).slice(0, MESSAGE_MAX) }));

  /** The start call worked: remember the visitor for this tab and greet them (once). */
  const begin = (next) => {
    setSession(next);
    saveSession(next);
    setExpired(false);
    setMessages((all) => (all.some((m) => m.kind === 'greeting') ? all : [...all, GREETING()]));
  };

  /** A typed question goes to the model. Every failure path ends in the same fixed hand-off message; a raw error is never shown. */
  const ask = async (raw) => {
    const text = raw.trim();
    if (busy || !session?.chatToken || text.length < MESSAGE_MIN || text.length > MESSAGE_MAX) return;
    const id = nextId();
    const history = historyOf(messages);
    setMessages((all) => [...all, { id, role: 'user', text }]);
    setLastAsked(text);
    setDraft('');
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const res = await sendMessage({ chatToken: session.chatToken, message: text, history, lang }, controller.signal);
      const reply = typeof res?.reply === 'string' ? res.reply.trim() : '';
      push(reply ? { role: 'assistant', kind: 'reply', text: reply } : { role: 'assistant', kind: 'fallback', asked: text }); // `{ unavailable: true }` lands here
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (err?.status === 401) {
        // The 2-hour token ran out: ask for the start form again, quietly, and give the question back to the visitor.
        setMessages((all) => all.filter((m) => m.id !== id));
        setDraft(text);
        const next = { name: session.name, phone: session.phone, chatToken: null };
        setSession(next);
        saveSession(next);
        setExpired(true);
      } else {
        push({ role: 'assistant', kind: 'fallback', asked: text }); // offline, 429, 5xx
      }
    } finally {
      setBusy(false);
    }
  };

  /** A quick question: the question shows as the visitor's bubble, the fixed answer follows after a short natural pause. */
  const pick = (chip) => {
    if (busy) return;
    setMessages((all) => [...all, { id: nextId(), role: 'user', chip }]);
    const finish = () => {
      push({ role: 'assistant', kind: 'chip', chip, plain: plainOf(answerBlocks(chip, t, liveOffer)) });
      setBusy(false);
    };
    if (reducedMotion()) {
      finish();
      return;
    }
    setBusy(true);
    timer.current = setTimeout(finish, CHIP_DELAY_MS + Math.random() * CHIP_JITTER_MS);
  };

  const markSeen = () => setSeen(messages.length);
  const unseen = messages.length > seen && messages.slice(seen).some((m) => m.role === 'assistant');

  return { session, messages, busy, draft, setDraft, lastAsked, expired, liveOffer, begin, ask, pick, markSeen, unseen };
}
