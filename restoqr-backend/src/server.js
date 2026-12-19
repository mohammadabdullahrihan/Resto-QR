import http from 'node:http';
import { env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { createApp } from './app.js';
import { initSockets } from './sockets/index.js';
import { startJobs } from './jobs/index.js';
import { logger } from './utils/logger.js';
import { initSentry, closeSentry } from './config/sentry.js';

initSentry(); // no-op unless SENTRY_DSN is set

await connectDb();

const server = http.createServer(createApp());
initSockets(server);

const jobs = env.JOBS_ENABLED ? startJobs() : null;

server.listen(env.PORT, () => logger.info(`RestoQR API listening on :${env.PORT} (${env.NODE_ENV})`));

async function shutdown(signal) {
  logger.info(`${signal} received, shutting down`);
  jobs?.stop();
  server.close(async () => {
    await closeSentry();
    await disconnectDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
