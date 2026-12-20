// The API as a child process of `npm run perf`: the real createApp() + sockets on an ephemeral port, so the load
// generator and the server do not share an event loop. Reports its port to the parent over IPC.
import './env.mjs';
import http from 'node:http';
import { connectDb, disconnectDb } from '../../src/config/db.js';
import { createApp } from '../../src/app.js';
import { initSockets } from '../../src/sockets/index.js';

await connectDb(process.env.MONGODB_URI);
const server = http.createServer(createApp());
initSockets(server);
server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));

const stop = async () => {
  server.closeAllConnections?.();
  server.close();
  await disconnectDb();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
process.on('disconnect', stop); // the parent died: do not linger
process.on('message', (m) => {
  if (m === 'cpu') process.send({ cpu: process.cpuUsage() }); // the parent asks how much CPU the API has used so far
});
