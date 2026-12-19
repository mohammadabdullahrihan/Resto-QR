import { create } from 'zustand';

// 'idle' (not started) | 'connecting' | 'live' | 'down' (was live or tried, now disconnected).
export const useSocketStore = create((set) => ({ status: 'idle', setStatus: (status) => set({ status }) }));
