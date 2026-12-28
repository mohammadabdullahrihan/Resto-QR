import { publicApi } from '../../lib/api.js';

// The site chat's two endpoints (docs/02 §4.0 H11, D79) and the tab's small memory of who is chatting.
// POST /public/chat/start   {name, phone, lang?, website?}                  -> { chatToken }
// POST /public/chat/message {chatToken, message, history, lang}             -> { reply } | { unavailable: true }
// No sign-in; the token is a 2-hour value that ties this tab to the lead the start call saved.

export const startChat = (body) => publicApi('/public/chat/start', { method: 'POST', body });
export const sendMessage = (body, signal) => publicApi('/public/chat/message', { method: 'POST', body, signal });

/** sessionStorage key: the visitor's name, phone and chat token live for this tab only (never localStorage). */
export const SESSION_KEY = 'restoqr.chat';

/** What this tab remembers: { name, phone, chatToken | null }, or null when nothing (or something unreadable) is stored. */
export function loadSession() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null');
    if (!raw || typeof raw.name !== 'string' || typeof raw.phone !== 'string') return null;
    return { name: raw.name, phone: raw.phone, chatToken: typeof raw.chatToken === 'string' && raw.chatToken ? raw.chatToken : null };
  } catch {
    return null; // storage blocked or the value is not JSON: start fresh
  }
}

export function saveSession(session) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage blocked (private mode): the chat still works for as long as the page stays open.
  }
}
