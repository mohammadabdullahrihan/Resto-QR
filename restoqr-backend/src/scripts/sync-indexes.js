// Create / reconcile every index declared in the models (05_Schema "Indexes" of each collection).
// Production runs with autoIndex off (src/config/db.js), so run this on every deploy that touches a schema:
//   npm run db:indexes            -> builds missing indexes, drops indexes no model declares
//   npm run db:indexes -- --dry   -> only prints what would change
// Idempotent. Unique indexes (idempotency keys, trxId, order numbers) are what make retries safe: a failure here is fatal.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import mongoose from '../config/mongoose.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { logger } from '../utils/logger.js';

const dry = process.argv.includes('--dry');
const modelsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'models');
const skip = new Set(['dto.js', 'enums.js']);

async function main() {
  for (const f of fs.readdirSync(modelsDir).filter((n) => n.endsWith('.js') && !skip.has(n))) {
    await import(pathToFileURL(path.join(modelsDir, f)).href);
  }
  await connectDb();
  let failed = 0;
  for (const model of Object.values(mongoose.models)) {
    try {
      if (dry) {
        const diff = await model.diffIndexes();
        logger.info({ model: model.modelName, toCreate: diff.toCreate.length, toDrop: diff.toDrop.length }, 'index diff');
      } else {
        const dropped = await model.syncIndexes();
        logger.info({ model: model.modelName, dropped }, 'indexes synced');
      }
    } catch (err) {
      failed += 1;
      logger.error({ model: model.modelName, err: err.message }, 'index sync failed');
    }
  }
  await disconnectDb();
  if (failed) process.exit(1);
}

main().catch((err) => {
  logger.error({ err: err.message }, 'db:indexes failed');
  process.exit(1);
});
