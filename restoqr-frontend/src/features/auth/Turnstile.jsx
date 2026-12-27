import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

// Cloudflare Turnstile (D54). The script is loaded the first time a screen needs it (never on the customer pages) and the widget is
// rendered explicitly. `onToken(token)` gets the token when the visitor passes, and `null` when it expires or fails; each token works once,
// so the screen bumps `resetKey` after every attempt to ask for a fresh one.
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise;

function loadScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = SCRIPT;
    el.async = true;
    el.onload = () => resolve(window.turnstile);
    el.onerror = () => {
      scriptPromise = undefined;
      reject(new Error('turnstile script failed'));
    };
    document.head.appendChild(el);
  });
  return scriptPromise;
}

export default function Turnstile({ siteKey, onToken, resetKey = 0 }) {
  const { i18n } = useTranslation();
  const box = useRef(null);
  const widget = useRef(null);
  const cb = useRef(onToken);
  useEffect(() => {
    cb.current = onToken;
  });

  useEffect(() => {
    if (!siteKey) return undefined;
    let gone = false;
    loadScript()
      .then((turnstile) => {
        if (gone || !box.current) return;
        widget.current = turnstile.render(box.current, {
          sitekey: siteKey,
          theme: 'auto',
          language: i18n.language?.startsWith('bn') ? 'bn' : 'en',
          callback: (token) => cb.current(token),
          'expired-callback': () => cb.current(null),
          'error-callback': () => cb.current(null),
        });
      })
      .catch(() => cb.current(null));
    return () => {
      gone = true;
      if (widget.current != null && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey, i18n.language]);

  useEffect(() => {
    if (resetKey && widget.current != null && window.turnstile) window.turnstile.reset(widget.current);
  }, [resetKey]);

  if (!siteKey) return null;
  return <div ref={box} className="flex min-h-16 justify-center" />;
}
