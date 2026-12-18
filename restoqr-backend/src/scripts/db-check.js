// Verifies the configured MongoDB is reachable AND supports transactions (replica set).
import mongoose from '../config/mongoose.js';
import { env } from '../config/env.js';

await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
const col = mongoose.connection.collection('_dbcheck');
const session = await mongoose.connection.startSession();
try {
  await session.withTransaction(async () => {
    await col.insertOne({ at: new Date() }, { session });
    await col.deleteMany({}, { session });
  });
  console.log('OK: connected and transactions work');
} catch (err) {
  console.error(`FAIL: ${err.message}`);
  process.exitCode = 1;
} finally {
  await session.endSession();
  await mongoose.disconnect();
}
