import { useCallback, useEffect, useState } from 'react';

// "Keep it as an app" for a guest (D99). The browser's install offer is captured early by public/guest-init.js (window.rqInstall);
// this hook only reads it. Nothing secret is stored: one timestamp so a "not now" is respected for two weeks.
const DISMISS_KEY = 'rq.guestInstallDismissedAt';
const DISMISS_MS = 14 * 86_400_000;

const dismissedAt = () => {
  try {
    return Number(localStorage.getItem(DISMISS_KEY)) || 0;
  } catch {
    return 0;
  }
};
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches === true || window.navigator.standalone === true;

export function useGuestInstall() {
  const [event, setEvent] = useState(() => window.rqInstall ?? null);
  const [hidden, setHidden] = useState(() => Date.now() - dismissedAt() < DISMISS_MS);

  useEffect(() => {
    const sync = () => setEvent(window.rqInstall ?? null);
    window.addEventListener('rq-install', sync);
    sync(); // the offer may have arrived between the first render and now
    return () => window.removeEventListener('rq-install', sync);
  }, []);

  const remember = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* storage blocked: the card simply shows again next visit */
    }
    setHidden(true);
  }, []);

  const install = useCallback(async () => {
    const e = window.rqInstall;
    if (!e) return 'unavailable';
    window.rqInstall = null; // the browser lets an offer be used once
    setEvent(null);
    try {
      await e.prompt();
      const { outcome } = await e.userChoice;
      if (outcome === 'dismissed') remember();
      return outcome;
    } catch {
      return 'unavailable';
    }
  }, [remember]);

  const available = Boolean(event) && !standalone() && !hidden;
  return { available, install, dismiss: remember };
}
