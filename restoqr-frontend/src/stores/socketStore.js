import { create } from 'zustand';

// 'idle' (not started) | 'connecting' | 'live' | 'down' (was live or tried, now disconnected) | 'polling' (this build has no socket, VITE_REALTIME=off).
export const useSocketStore = create((set) => ({ status: 'idle', setStatus: (status) => set({ status }) }));
