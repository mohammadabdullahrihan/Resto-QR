import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

// Alerts to a staff phone (D96). The browser asks the person once, the push service gives this phone an address, and our server
// keeps that address with the person's role. Nothing here runs for guests. Works only where the browser has the Push API and
// the app's service worker is installed (a production build; in development there is none and the control stays hidden).

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// The server's public key is URL-safe base64; the browser wants raw bytes.
function keyBytes(base64Url) {
  const padded = `${base64Url}${'='.repeat((4 - (base64Url.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function registration() {
  return navigator.serviceWorker.getRegistration(); // undefined when the app's worker is not installed (never waits forever)
}

/**
 * `state`: 'off' (not asked or turned off) | 'on' | 'blocked' (the browser's permission is denied) | 'unavailable' (not supported,
 * or this server has no keys, or not yet known). `busy` while a request is going. `enable()` resolves to `true`, or the reason it
 * failed: 'off'/'blocked' (the person said no), 'worker' (the app's worker is not ready), 'service' (the browser's push service
 * could not be reached), 'server' (our server refused or was unreachable).
 */
export function usePush() {
  const supported = pushSupported();
  const [state, setState] = useState('unavailable');
  const [key, setKey] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported) return undefined;
    let live = true;
    (async () => {
      try {
        const { publicKey } = await api('/push/config');
        const reg = await registration();
        if (!live || !publicKey || !reg) return;
        setKey(publicKey);
        if (Notification.permission === 'denied') return setState('blocked');
        setState((await reg.pushManager.getSubscription()) ? 'on' : 'off');
      } catch {
        /* no alerts offered: the app works the same without them */
      }
    })();
    return () => {
      live = false;
    };
  }, [supported]);

  const enable = useCallback(async () => {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission(); // must come from a tap
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off');
        return permission === 'denied' ? 'blocked' : 'off';
      }
      const reg = await registration();
      if (!reg) return 'worker';
      let sub;
      try {
        sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
      } catch (err) {
        // The browser could not reach its own push service (a blocked or unsupported browser, no Google services, bad network).
        console.warn('push: the browser refused to subscribe:', err?.name, err?.message);
        return 'service';
      }
      // Only what the server stores: `toJSON()` also has `expirationTime`, which a strict server body refuses (found live, D105).
      const { endpoint, keys } = sub.toJSON();
      await api('/push/subscribe', { method: 'POST', body: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } } });
      setState('on');
      return true;
    } catch (err) {
      console.warn('push: enabling failed after the browser step:', err?.name, err?.message, err?.status, err?.code);
      return 'server';
    } finally {
      setBusy(false);
    }
  }, [key]);

  const disable = useCallback(async () => {
    setBusy(true);
    try {
      const sub = await (await registration())?.pushManager.getSubscription();
      if (sub) {
        await api('/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => {}); // the phone stops either way
        await sub.unsubscribe();
      }
      setState('off');
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, busy, enable, disable };
}
