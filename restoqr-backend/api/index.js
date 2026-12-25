// Vercel entry (serverless). Vercel runs this file once per function instance and calls the exported handler per request.
// The normal long-running server is src/server.js (Render / Railway / VPS); this file exists only for Vercel and
// deliberately starts nothing else:
//   - no Socket.IO (serverless functions cannot hold WebSockets): clients fall back to polling / refetching;
//   - no background jobs (idle table sessions are not closed automatically, orphaned images are not deleted).
import { connectDb } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { initSentry } from '../src/config/sentry.js';

initSentry(); // no-op unless SENTRY_DSN is set
await connectDb(); // once per cold start; warm instances reuse the connection

export default createApp();
