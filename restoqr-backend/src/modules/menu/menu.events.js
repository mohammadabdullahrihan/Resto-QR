import { emitSafe } from '../../sockets/emit.js';
import { EVENTS, ROOMS } from '../../sockets/events.js';

/** Tell every staff device of this restaurant that the menu changed (they refetch or patch). */
export const emitMenuUpdated = (restaurantId, payload = {}) => emitSafe(restaurantId, ROOMS.ALL, EVENTS.MENU_UPDATED, { version: Date.now(), ...payload });
