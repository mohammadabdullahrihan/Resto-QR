// Docker-free local MongoDB 7.0 replica set (needed for transactions, see docs/04_TRD.md §1.4).
// Reuses the mongod binary that mongodb-memory-server downloads for the tests (~/.cache/mongodb-binaries).
// Data persists in ./.data/db between runs. Usage: npm run db:dev   (keep it running in its own terminal)
import path from 'node:path';
import fs from 'node:fs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.MONGOMS_VERSION ||= '7.0.14';

const PORT = Number(process.env.DEV_DB_PORT || 27017);
const dbPath = path.resolve(process.cwd(), '.data/db');
fs.mkdirSync(dbPath, { recursive: true });

const rs = await MongoMemoryReplSet.create({
  replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
  instanceOpts: [{ port: PORT, dbPath, ip: '127.0.0.1' }],
});

console.log(`MongoDB replica set ready (data: ${dbPath})`);
console.log(`MONGODB_URI=mongodb://127.0.0.1:${PORT}/restoqr?replicaSet=rs0`);
console.log('Ctrl+C to stop. Data is kept.');

const stop = async () => {
  await rs.stop({ doCleanup: false });
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
