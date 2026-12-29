import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { verifyAccessToken, verifyTableToken } from '../modules/auth/tokens.js';
import { checkAccount } from '../utils/accountGuard.js';
import { loadTableSession } from '../middleware/tableAuth.js';
import { ROOMS } from './events.js';
import { logger } from '../utils/logger.js';

// Role -> rooms a staff socket may join. Rooms are namespaced by restaurantId so one
// restaurant can never receive another's events. Every staff member also joins `all`, for
// restaurant-wide events such as settings:updated. Customers join ONLY their own table's room.
const ROLE_ROOMS = {
  waiter: [ROOMS.WAITERS],
  kitchen: [ROOMS.KITCHEN],
  cashier: [ROOMS.WAITERS],
  manager: [ROOMS.WAITERS, ROOMS.KITCHEN],
  owner: [ROOMS.WAITERS, ROOMS.KITCHEN],
};

export const roomsForRole = (role) => (role in ROLE_ROOMS ? [...ROLE_ROOMS[role], ROOMS.ALL] : []);

const roomName = (restaurantId, room) => `r:${restaurantId}:${room}`;

let io;

/** Staff: a normal (non-limited) access token of an active user of an active restaurant. */
async function authStaff(token) {
  const p = verifyAccessToken(token);
  if (!p.restaurantId) throw new Error('NO_TENANT');
  if (p.lim) throw new Error('UNAUTHORIZED'); // limited session (temporary password / 2FA not done)
  if ((await checkAccount(p.sub, p.restaurantId, p.role)) !== 'ok') throw new Error('UNAUTHORIZED');
  return { kind: 'staff', userId: String(p.sub), role: p.role, restaurantId: String(p.restaurantId), exp: p.exp };
}

/** Customer: a table-session token whose table is still active and whose QR was not rotated. */
async function authTable(token) {
  const p = verifyTableToken(token);
  const session = await loadTableSession(p);
  // `'suspended'` is a truthy string: only a real session object passes. A token from a previous party (older
  // guestEpoch) must not receive the next party's live events either, so it gets no socket at all.
  if (!session || typeof session !== 'object') throw new Error('UNAUTHORIZED');
  if ((p.ge ?? 0) !== (session.table.guestEpoch ?? 0)) throw new Error('UNAUTHORIZED');
  return { kind: 'table', takeaway: session.table.kind === 'takeaway', tableId: String(p.tableId), restaurantId: String(p.restaurantId), exp: p.exp };
}

export function initSockets(httpServer) {
  io = new Server(httpServer, { cors: { origin: env.CLIENT_ORIGINS, credentials: true } });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token ?? '';
    try {
      let who;
      try {
        who = await authStaff(token);
      } catch (staffErr) {
        if (staffErr.message === 'NO_TENANT') throw staffErr;
        who = await authTable(token); // not a (valid) staff token: maybe a customer's table token
      }
      socket.data.who = who;
      return next();
    } catch (err) {
      return next(new Error(err.message === 'NO_TENANT' ? 'NO_TENANT' : 'UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const who = socket.data.who;
    // A takeaway guest shares the link with strangers, so there is no room for them: their page polls instead (D98).
    const rooms = who.kind === 'staff' ? roomsForRole(who.role) : who.takeaway ? [] : [ROOMS.table(who.tableId)];
    for (const room of rooms) socket.join(roomName(who.restaurantId, room));
    socket.join(`rest:${who.restaurantId}`); // every socket of the restaurant, used only to drop them on suspension
    if (who.kind === 'staff') socket.join(`u:${who.userId}`);
    // A token is only checked at the handshake, so end the socket when the token itself expires. The
    // client reconnects with a fresh token (and a fresh account check); a logged-out or stolen
    // session therefore stops receiving events within one token lifetime.
    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, who.exp * 1000 - Date.now()));
    timer.unref?.();
    socket.on('disconnect', () => clearTimeout(timer));
    logger.debug({ kind: who.kind, role: who.role, restaurantId: who.restaurantId }, 'socket connected');
  });

  return io;
}

export const getIo = () => io;

/** Emit to a restaurant-scoped room, e.g. emitToRoom(restaurantId, 'waiters', 'order:new', order). */
export const emitToRoom = (restaurantId, room, event, payload) => io?.to(roomName(restaurantId, room)).emit(event, payload);

export const disconnectRestaurant = (restaurantId) => io?.in(`rest:${restaurantId}`).disconnectSockets(true);
export const disconnectRoom = (restaurantId, room) => io?.in(roomName(restaurantId, room)).disconnectSockets(true);
export const disconnectUser = (userId) => io?.in(`u:${userId}`).disconnectSockets(true);
