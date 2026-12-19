import { io } from 'socket.io-client';
import { EVENTS } from '../../lib/events.js';

// The customer's live link (docs/02 §2.3): the table token joins ONLY this table's room, so the events here
// are about this table's orders. This file is imported dynamically by the tracking page, so socket.io never
// weighs on the menu's first load. The caller polls whenever `onState` says 'down'.

/**
 * Connect with the table token. `onEvent(payload | null)` fires for every order event (`null` = just
 * (re)connected, refetch to catch up). Returns a function that closes the connection.
 */
export function connectTable(token, { onEvent, onState }) {
  const socket = io(import.meta.env.VITE_API_BASE || undefined, { auth: { token }, withCredentials: true });
  socket.on('connect', () => {
    onState('live');
    onEvent(null);
  });
  socket.on('disconnect', () => onState('down'));
  socket.on('connect_error', () => onState('down'));
  for (const name of [EVENTS.ORDER_CONFIRMED, EVENTS.ORDER_REJECTED, EVENTS.ORDER_STATUS]) socket.on(name, (payload) => onEvent(payload));
  return () => {
    socket.removeAllListeners();
    socket.disconnect();
  };
}
