import { io } from 'socket.io-client';
import { useAuthStore } from '../stores/authStore.js';

let socket = null;

/** Staff socket. Auth is a function so every reconnect sends the CURRENT access token. */
export function getSocket() {
  if (!socket) {
    socket = io(import.meta.env.VITE_API_BASE || undefined, {
      autoConnect: false,
      withCredentials: true,
      auth: (cb) => cb({ token: useAuthStore.getState().accessToken }),
    });
  }
  return socket;
}

export function connectSocket() {
  const s = getSocket();
  if (!s.connected) s.connect();
  return s;
}

// The instance is kept (only disconnected): screens subscribe to it with useSocketEvent, and those listeners must
// survive a sign-out/offline/reconnect cycle instead of staying attached to an abandoned instance.
export function disconnectSocket() {
  socket?.disconnect();
}
