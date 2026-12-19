import { create } from 'zustand';

// Per kind of call: when it may be made again (`until`) and when the countdown began (`from`), epoch ms.
// Memory only: after a reload the server answers 429 with the seconds left.
const NONE = { until: 0, from: 0 };
export const useCooldown = create((set) => ({
  waiter: NONE,
  bill: NONE,
  start: (type, seconds) => set({ [type]: { until: Date.now() + seconds * 1000, from: Date.now() } }),
  reset: () => set({ waiter: NONE, bill: NONE }),
}));
