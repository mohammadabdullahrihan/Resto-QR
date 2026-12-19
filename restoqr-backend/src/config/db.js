import mongoose from './mongoose.js';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

export async function connectDb(uri = env.MONGODB_URI) {
  // In production indexes are created by `npm run db:indexes` (a deploy step), never as a side effect of booting:
  // an index build on a live collection can stall requests, and a failed unique-index build must be seen, not hidden.
  if (env.NODE_ENV === 'production') mongoose.set('autoIndex', false);
  await mongoose.connect(uri);
  logger.info('MongoDB connected');
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
