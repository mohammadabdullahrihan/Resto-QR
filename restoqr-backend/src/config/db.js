import mongoose from './mongoose.js';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

export async function connectDb(uri = env.MONGODB_URI) {
  // In production indexes are created by `npm run db:indexes` (a deploy step), never as a side effect of booting:
  // an index build on a live collection can stall requests, and a failed unique-index build must be seen, not hidden.
  if (env.NODE_ENV === 'production') mongoose.set('autoIndex', false);
  await mongoose.connect(uri);
  logger.info('MongoDB connected');
  if (env.NODE_ENV !== 'production') await dropLegacySessionIndex();
}

/**
 * Before the takeaway link (D98) a table could have one open session, enforced by a unique index on {restaurantId, tableId}. It is now
 * {restaurantId, tableId, partyKey}. Mongoose builds the new index but never drops the old one, which would refuse a second takeaway order. In
 * production `npm run db:indexes` does this on deploy; everywhere else it is done here, once, and it is a no-op afterwards.
 */
async function dropLegacySessionIndex() {
  try {
    await mongoose.connection.collection('tablesessions').dropIndex('restaurantId_1_tableId_1');
  } catch {
    /* no such index (new database, or already dropped), or no such collection yet */
  }
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
