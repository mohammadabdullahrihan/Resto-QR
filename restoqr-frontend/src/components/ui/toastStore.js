import { create } from 'zustand';

// Toasts (03 §7.8): 4 s; errors 6 s; with an action (undo) 5 s; at most 3 on screen. A toast is never the
// only place a form error appears. Call `toast.error(msg)` etc. from anywhere, no hook needed.
const MAX = 3;
const DURATION = { success: 4000, info: 4000, error: 6000, action: 5000 };
let nextId = 1;
const timers = new Map();

export const useToastStore = create((set, get) => ({
  toasts: [],
  show({ message, tone = 'info', action, duration }) {
    const id = nextId++;
    set((s) => ({ toasts: [...s.toasts, { id, message, tone, action }].slice(-MAX) }));
    timers.set(id, setTimeout(() => get().dismiss(id), duration ?? (action ? DURATION.action : DURATION[tone])));
    return id;
  },
  dismiss(id) {
    clearTimeout(timers.get(id));
    timers.delete(id);
    set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
  },
  clear() {
    timers.forEach(clearTimeout);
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

