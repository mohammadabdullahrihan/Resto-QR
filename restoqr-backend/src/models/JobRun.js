import mongoose from '../config/mongoose.js';

// One row per background job: when it may run next. Not tenant data (no restaurantId), shared by
// every server instance, which is what makes "run at most once per interval" hold with several of them.
const jobRunSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    nextRunAt: { type: Date, required: true },
    lastRunAt: Date,
    lastFinishedAt: Date,
    lastResult: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true },
);

export const JobRun = mongoose.model('JobRun', jobRunSchema);

const isDuplicateKey = (e) => e?.code === 11000;

/**
 * Try to take the next run of a job. Exactly one caller wins per interval, however many server
 * instances race: the winner pushes `nextRunAt` forward in the same atomic step that claims it.
 * (If the row exists but is not due, the upsert tries to insert a second row of that name, the
 * unique index refuses, and the caller simply loses.)
 */
export async function claimRun(name, everyMs, now = new Date()) {
  try {
    await JobRun.findOneAndUpdate({ name, nextRunAt: { $lte: now } }, { $set: { nextRunAt: new Date(now.getTime() + everyMs), lastRunAt: now } }, { upsert: true });
    return true;
  } catch (e) {
    if (isDuplicateKey(e)) return false;
    throw e;
  }
}

export const finishRun = (name, result, now = new Date()) => JobRun.updateOne({ name }, { $set: { lastFinishedAt: now, lastResult: result } });
