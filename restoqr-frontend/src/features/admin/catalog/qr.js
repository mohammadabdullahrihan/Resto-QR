import { useEffect, useState } from 'react';

/**
 * The origin customers' phones open: the public app domain, else the origin this admin runs on.
 * (VITE_PUBLIC_APP_URL is how production points at e.g. https://app.<domain>; see .env.example.)
 */
export const publicAppOrigin = () => (import.meta.env.VITE_PUBLIC_APP_URL || window.location.origin).replace(/\/+$/, '');

/** The URL a table's QR encodes (02 A4). The token is the secret part: it is only shown to owner/manager. */
export const tableQrUrl = (slug, qrToken, origin = publicAppOrigin()) => `${origin}/r/${encodeURIComponent(slug)}/t/${encodeURIComponent(qrToken)}`;

/** The same link with a readable stand-in for the secret token, for the "QR opens" line: a real "…" (not percent-encoded, which looked like a broken link). */
export const tableQrExample = (slug, origin = publicAppOrigin()) => `${origin}/r/${encodeURIComponent(slug)}/t/…`;

/** True when the link points at this computer only (localhost, 127.x, ::1): a customer's phone cannot open it. */
export const isLocalOrigin = (origin) => /^https?:\/\/(localhost|127(\.\d{1,3}){3}|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(origin);

const QR_OPTIONS = { errorCorrectionLevel: 'M', margin: 1, width: 512 };

/**
 * Renders QR codes as PNG data URLs (img-src allows `data:`; no inline styles or canvas in the DOM).
 * The qrcode library loads on demand. Returns { codes: { [url]: dataUrl }, ready, failed, retry }.
 */
export function useQrCodes(urls) {
  const [codes, setCodes] = useState({});
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const key = urls.join('\n');

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const { default: QRCode } = await import('qrcode');
        const list = key.split('\n');
        const images = await Promise.all(list.map((url) => QRCode.toDataURL(url, QR_OPTIONS)));
        if (cancelled) return;
        setCodes(Object.fromEntries(list.map((url, i) => [url, images[i]])));
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, attempt]);

  const ready = urls.length > 0 && urls.every((u) => codes[u]);
  return { codes, ready, failed, retry: () => setAttempt((n) => n + 1) };
}
