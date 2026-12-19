import { create } from 'zustand';

// New-order chime for the waiter app. Browsers refuse audio until the user has interacted, so the
// sound is OFF until someone presses "enable sound" (a user gesture creates/resumes the AudioContext).
// The choice is remembered; after a reload the context is unlocked again by the first tap or key press
// (`unlockOnGesture`). Nothing here ever plays on its own before that.
const KEY = 'waiter.sound';
let ctx = null;

const readPref = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};
const writePref = (on) => {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Private mode: the choice just is not remembered.
  }
};

function context() {
  if (ctx) return ctx;
  const Ctor = typeof window === 'undefined' ? null : (window.AudioContext ?? window.webkitAudioContext ?? null);
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Must be called synchronously from a user gesture the first time. Resolves true when audio can play. */
async function resume() {
  const c = context();
  if (!c) return false;
  try {
    if (c.state === 'suspended') await c.resume();
    return c.state === 'running';
  } catch {
    return false;
  }
}

/** Two short notes. Returns false when audio is not available (nothing is thrown). */
export function playChime() {
  const c = ctx;
  if (!c || c.state !== 'running') return false;
  try {
    const start = c.currentTime;
    [880, 1175].forEach((freq, i) => {
      const at = start + i * 0.18;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(at);
      osc.stop(at + 0.18);
    });
    return true;
  } catch {
    return false;
  }
}

export const useSoundStore = create((set, get) => ({
  enabled: readPref(), // the remembered choice
  unlocked: false, // audio is allowed to play in this page load
  /** Call from a click handler: that gesture is what unlocks audio. */
  async enable() {
    writePref(true);
    set({ enabled: true });
    const ok = await resume();
    set({ unlocked: ok });
    if (ok) playChime(); // feedback, and proof it works
    return ok;
  },
  disable() {
    writePref(false);
    set({ enabled: false });
  },
  /** First tap/key of a page load, when the choice was remembered. */
  async unlockOnGesture() {
    if (!get().enabled || get().unlocked) return;
    set({ unlocked: await resume() });
  },
  /** A new order arrived: chime only if the waiter turned sound on and audio is unlocked. */
  notify() {
    const { enabled, unlocked } = get();
    if (enabled && unlocked) playChime();
  },
}));

/** Vibrate, where the device supports it and the user has already interacted with the page. */
export function vibrate() {
  try {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // Not supported: ignore.
  }
}
