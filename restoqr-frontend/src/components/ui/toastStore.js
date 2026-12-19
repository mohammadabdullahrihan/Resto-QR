import { create } from 'zustand';

// Toasts (03 §7.8): 4 s; errors 6 s; with an action (undo) 8 s so it can be reached and used; at most 3 on
// screen. The timer pauses while the pointer is over a toast or focus is inside it (`hold`/`release`), and
// resumes with the time that was left. A toast is never the only place a form error appears.
// Call `toast.error(msg)` etc. from anywhere, no hook needed.
const MAX = 3;
const DURATION = { success: 4000, info: 4000, error: 6000, action: 8000 };
let nextId = 1;
const timers = new Map(); // id -> { timeout, remaining, startedAt, holds:Set }

function arm(id, get) {
  const entry = timers.get(id);
  if (!entry) return;
  entry.startedAt = Date.now();
  entry.timeout = setTimeout(() => get().dismiss(id), entry.remaining);
}

export const useToastStore = create((set, get) => ({
  toasts: [],
  show({ message, tone = 'info', action, duration }) {
    const id = nextId++;
    const ms = action ? Math.max(duration ?? 0, DURATION.action) : (duration ?? DURATION[tone]);
    set((s) => {
      const toasts = [...s.toasts, { id, message, tone, action }];
      for (const dropped of toasts.slice(0, -MAX)) {
        clearTimeout(timers.get(dropped.id)?.timeout);
        timers.delete(dropped.id);
      }
      return { toasts: toasts.slice(-MAX) };
    });
    timers.set(id, { timeout: null, remaining: ms, startedAt: 0, holds: new Set() });
    arm(id, get);
    return id;
  },
  /** Pause the auto-dismiss timer (pointer over the toast, focus inside it). `reason` lets both hold at once. */
  hold(id, reason = 'pointer') {
    const entry = timers.get(id);
    if (!entry) return;
    if (!entry.holds.size) {
      clearTimeout(entry.timeout);
      entry.remaining = Math.max(entry.remaining - (Date.now() - entry.startedAt), 1000); // never less than 1 s after a pause
    }
    entry.holds.add(reason);
  },
  release(id, reason = 'pointer') {
    const entry = timers.get(id);
    if (!entry || !entry.holds.delete(reason) || entry.holds.size) return;
    arm(id, get);
  },
  dismiss(id) {
    clearTimeout(timers.get(id)?.timeout);
    timers.delete(id);
    set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
  },
  clear() {
    timers.forEach((e) => clearTimeout(e.timeout));
    timers.clear();
    set({ toasts: [] });
  },
}));

const show = (tone) => (message, opts = {}) => useToastStore.getState().show({ message, tone, ...opts });
export const toast = {
  success: show('success'),
  error: show('error'),
  info: show('info'),
  /** `toast.undo(message, { label, onClick })` */
  undo: (message, action) => useToastStore.getState().show({ message, tone: 'info', action }),
};
