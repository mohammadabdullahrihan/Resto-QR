import { emitToRoom } from '../../sockets/index.js';

/** Tell every staff device of this restaurant that the menu changed (they refetch or patch). */
export const emitMenuUpdated = (restaurantId, payload = {}) =>
  emitToRoom(restaurantId, 'all', 'menu:updated', { version: Date.now(), ...payload });
