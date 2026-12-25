import { useEffect } from 'react';
import { create } from 'zustand';

// Alert sounds for the staff screens (waiter: new order, kitchen: new ticket, cashier: a table asks for the bill).
// Browsers refuse audio until the user has interacted, so every role's sound is OFF until someone presses
// "turn sound on" (that gesture creates/resumes the one shared AudioContext). The choice is remembered per role in
// localStorage; after a reload the context is unlocked again by the first tap or key press (`useSoundUnlock`).
// Nothing here ever plays on its own before that. No audio files: the tones are generated with the Web Audio API.

export const SOUND_ROLES = Object.freeze(['waiter', 'kitchen', 'cashier']);

/**
 * Named tones. They are told apart by length and pitch contour, because one person may stand between two screens.
 * They have to be heard over a busy room on a small tablet or laptop speaker, which barely plays anything under ~500 Hz and
 * hides a very short or quiet note: so every tone sits at 780 Hz or higher, peaks near full level (0.9) and lasts over half a second.
 *  - waiterNew:   two rising notes, said twice, ~1.0 s
 *  - kitchenNew:  three equal short blips, ~0.6 s (shorter and more clipped than the waiter chime)
 *  - cashierBill: two falling notes, said twice, ~1.2 s
 * Each note: frequency (Hz), start offset (s) and length (s). Notes never overlap, so the level never adds up past the peak.
 */
export const TONES = Object.freeze({
  waiterNew: {
    type: 'triangle',
    peak: 0.9,
    notes: [{ freq: 880, at: 0, len: 0.18 }, { freq: 1175, at: 0.2, len: 0.18 }, { freq: 880, at: 0.6, len: 0.18 }, { freq: 1175, at: 0.8, len: 0.18 }],
  },
  kitchenNew: {
    type: 'triangle',
    peak: 0.9,
    notes: [{ freq: 784, at: 0, len: 0.16 }, { freq: 784, at: 0.22, len: 0.16 }, { freq: 784, at: 0.44, len: 0.16 }],
  },
  cashierBill: {
    type: 'triangle',
    peak: 0.9,
    notes: [{ freq: 1047, at: 0, len: 0.24 }, { freq: 784, at: 0.26, len: 0.24 }, { freq: 1047, at: 0.7, len: 0.24 }, { freq: 784, at: 0.96, len: 0.24 }],
  },
});

/** Which tone each role's screen plays. */
export const ROLE_TONE = Object.freeze({ waiter: 'waiterNew', kitchen: 'kitchenNew', cashier: 'cashierBill' });

// `waiter.sound` is the key the waiter app already used, so a remembered choice survives this refactor.
const prefKey = (role) => `${role}.sound`;
const readPref = (role) => {
  try {
    return localStorage.getItem(prefKey(role)) === '1';
  } catch {
    return false;
  }
};
const writePref = (role, on) => {
  try {
    localStorage.setItem(prefKey(role), on ? '1' : '0');
  } catch {
    // Private mode: the choice just is not remembered.
  }
};

let ctx = null;

function context() {
  if (ctx) return ctx;
  const Ctor = typeof window === 'undefined' ? null : (window.AudioContext ?? window.webkitAudioContext ?? null);
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    // A tablet that sleeps or a tab that goes to the background suspends audio; say so, so the toggle shows "tap to enable" again.
    ctx.addEventListener?.('statechange', () => {
      if (ctx) useStaffSound.setState({ unlocked: ctx.state === 'running' });
    });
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

/** Play one named tone. Returns false when the tone is unknown or audio is not available (nothing is thrown). */
export function playTone(name) {
  const tone = TONES[name];
  const c = ctx;
  if (!tone || !c || c.state !== 'running') return false;
  try {
    const start = c.currentTime;
    for (const { freq, at, len } of tone.notes) {
      const from = start + at;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = tone.type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, from);
      gain.gain.exponentialRampToValueAtTime(tone.peak, from + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, from + len);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(from);
      osc.stop(from + len + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}

export const useStaffSound = create((set, get) => ({
  /** The remembered on/off choice of each role. */
  prefs: Object.fromEntries(SOUND_ROLES.map((role) => [role, readPref(role)])),
  /** Audio is allowed to play in this page load (one AudioContext for all roles). */
  unlocked: false,
  /** Call from a click handler: that gesture is what unlocks audio. Resolves true when it works. */
  async enable(role) {
    writePref(role, true);
    set((s) => ({ prefs: { ...s.prefs, [role]: true } }));
    const ok = await resume();
    set({ unlocked: ok });
    if (ok) playTone(ROLE_TONE[role]); // feedback, and proof it works
    return ok;
  },
  disable(role) {
    writePref(role, false);
    set((s) => ({ prefs: { ...s.prefs, [role]: false } }));
  },
  /** First tap/key of a page load, when some role's choice was remembered. */
  async unlockOnGesture() {
    const { unlocked, prefs } = get();
    if (unlocked || !SOUND_ROLES.some((r) => prefs[r])) return;
    set({ unlocked: await resume() });
  },
  /** An alert for `role` arrived: play its tone only if that role turned sound on and audio is unlocked. */
  notify(role) {
    const { prefs, unlocked } = get();
    if (prefs[role] && unlocked) playTone(ROLE_TONE[role]);
  },
}));

/**
 * The sound was remembered but this page load has not had a gesture yet: the first tap or key unlocks it.
 * Mount once per staff screen that plays a sound.
 */
export function useSoundUnlock(role) {
  const wanted = useStaffSound((s) => s.prefs[role]);
  const unlocked = useStaffSound((s) => s.unlocked);
  useEffect(() => {
    if (!wanted || unlocked) return undefined;
    const unlock = () => useStaffSound.getState().unlockOnGesture();
    document.addEventListener('pointerdown', unlock, { once: true, capture: true });
    document.addEventListener('keydown', unlock, { once: true, capture: true });
    return () => {
      document.removeEventListener('pointerdown', unlock, { capture: true });
      document.removeEventListener('keydown', unlock, { capture: true });
    };
  }, [wanted, unlocked]);
}

/** Vibrate, where the device supports it and the user has already interacted with the page. */
export function vibrate() {
  try {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // Not supported: ignore.
  }
}
