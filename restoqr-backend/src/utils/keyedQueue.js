// Runs async jobs that share a key strictly one after the other (jobs with different keys run in parallel).
//
// Why it exists: every order of a restaurant increments ONE counter document inside its transaction
// (models/Counter.js, so numbers are consecutive and never burned by a rollback). MongoDB aborts a second
// transaction that touches a document an uncommitted one has changed, and the driver then retries at once.
// With 30 tables ordering together that is a retry storm: measured 1377 aborted attempts for 300 orders and
// a p95 of 3.8 s (scripts/perf). Queueing the transactions of one restaurant inside this process removes the
// conflicts between them; conflicts with OTHER processes are still handled by the transaction retry.
import { unavailable } from './errors.js';

const tails = new Map();

// A job that hangs (a stuck transaction) must not stall every later job of the same key until the process restarts:
// after this long the slot is released and the caller gets a 503 to retry. The hung job itself is not cancelled.
const JOB_TIMEOUT_MS = 20_000;

export async function runSerially(key, job, timeoutMs = JOB_TIMEOUT_MS) {
  const previous = tails.get(key) ?? Promise.resolve();
  let finish;
  const mine = new Promise((resolve) => {
    finish = resolve;
  });
  const tail = previous.then(() => mine); // `previous` and `mine` never reject, so the chain never breaks
  tails.set(key, tail);
  await previous;
  let timer;
  try {
    return await Promise.race([
      job(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(unavailable('The server is busy, please try again', 'QUEUE_TIMEOUT')), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    finish();
    if (tails.get(key) === tail) tails.delete(key); // nobody queued behind us: do not keep the key forever
  }
}
