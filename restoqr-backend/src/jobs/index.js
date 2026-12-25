import { claimRun, finishRun } from '../models/JobRun.js';
import { closeIdleSessions } from './closeIdleSessions.js';
import { cleanOrphanImages } from './cleanOrphanImages.js';
import { purgeHandledInquiries } from './purgeHandledInquiries.js';
import { logger } from '../utils/logger.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const JOBS = Object.freeze([
  { name: 'close-idle-sessions', everyMs: 15 * MINUTE, run: closeIdleSessions },
  { name: 'clean-orphan-images', everyMs: 7 * DAY, run: cleanOrphanImages },
  { name: 'purge-handled-inquiries', everyMs: DAY, run: purgeHandledInquiries }, // D43: contact messages kept 12 months after they are handled
]);

/**
 * Start the background jobs in this process. Every `tickMs` each job asks the database whether it is
 * due (`claim`); only one instance wins per interval, so running several API servers is safe. A job
 * that throws is logged and retried at its next interval; it never stops the server. Never started in
 * tests (server.js is the only caller). Returns `{ stop, tick }`.
 */
export function startJobs({ jobs = JOBS, tickMs = MINUTE, claim = claimRun, finish = finishRun, log = logger } = {}) {
  const running = new Set();

  async function tick() {
    for (const job of jobs) {
      if (running.has(job.name)) continue; // the previous run is still going
      running.add(job.name);
      try {
        if (await claim(job.name, job.everyMs)) {
          const result = await job.run();
          await finish(job.name, result);
          log.info({ job: job.name, result }, 'job finished');
        }
      } catch (err) {
        log.error({ job: job.name, err: err.message }, 'job failed');
      } finally {
        running.delete(job.name);
      }
    }
  }

  const timer = setInterval(tick, tickMs);
  timer.unref?.();
  void tick(); // catch up right after boot instead of waiting a full tick
  return { stop: () => clearInterval(timer), tick };
}
