import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';
import { logger } from '../utils/logger.js';

// Role -> rooms a staff socket may join. Rooms are namespaced by restaurantId so one
// restaurant can never receive another's events.
// Every staff member also joins `all`, for restaurant-wide events such as settings:updated.
const ROLE_ROOMS = {
  waiter: ['waiters'],
  kitchen: ['kitchen'],
  cashier: ['waiters'],
  manager: ['waiters', 'kitchen'],
  owner: ['waiters', 'kitchen'],
};

export const roomsForRole = (role) => (role in ROLE_ROOMS ? [...ROLE_ROOMS[role], 'all'] : []);

let io;

export function initSockets(httpServer) {
  io = new Server(httpServer, { cors: { origin: env.CLIENT_ORIGINS, credentials: true } });

  io.use((socket, next) => {
    try {
      const payload = verifyAccessToken(socket.handshake.auth?.token ?? '');
      if (!payload.restaurantId) return next(new Error('NO_TENANT'));
      socket.data.user = { id: payload.sub, role: payload.role, restaurantId: payload.restaurantId };
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
    // TODO(week 4): customer table-session tokens -> r:{restaurantId}:table:{tableId}
  });

  io.on('connection', (socket) => {
    const { restaurantId, role } = socket.data.user;
    for (const room of roomsForRole(role)) socket.join(`r:${restaurantId}:${room}`);
    logger.debug({ role, restaurantId }, 'socket connected');
  });

  return io;
}

export const getIo = () => io;

/** Emit to a restaurant-scoped room, e.g. emitToRoom(restaurantId, 'waiters', 'order:new', order). */
export const emitToRoom = (restaurantId, room, event, payload) =>
  io?.to(`r:${restaurantId}:${room}`).emit(event, payload);
