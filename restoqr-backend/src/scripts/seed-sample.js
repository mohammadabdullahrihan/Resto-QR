// Usage: npm run seed:sample              (development only; a second run does nothing)
//        npm run seed:sample -- --reset   (delete the sample restaurant and create it again, with fresh "right now" orders)
// The replay sends ~1,000 requests through the real app; keep its per-request log lines out of the terminal.
process.env.LOG_LEVEL ??= 'error';
const { env } = await import('../config/env.js');
const { connectDb, disconnectDb } = await import('../config/db.js');
const { seedSampleRestaurant } = await import('./seedSample.js');
const { SAMPLE, SAMPLE_PASSWORD, SAMPLE_STAFF } = await import('./sampleData.js');

if (env.NODE_ENV === 'production') {
  console.error('seed:sample refuses to run in production.');
  process.exit(1);
}
const hosts = (String(env.MONGODB_URI).match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/)?.[1] ?? '').split(',').map((h) => h.replace(/:\d+$/, '').replace(/^\[|\]$/g, ''));
if (String(env.MONGODB_URI).startsWith('mongodb+srv') || !hosts.every((h) => ['127.0.0.1', 'localhost', '::1'].includes(h))) {
  console.error('seed:sample only writes to a database on this machine (it creates logins with known passwords).');
  process.exit(1);
}
await connectDb();
const t0 = Date.now();
const r = await seedSampleRestaurant({ reset: process.argv.includes('--reset'), log: (m) => console.log(m) });
if (!r.created) console.log(`"${SAMPLE.slug}" already exists: nothing changed. (Run \`npm run seed:sample -- --reset\` to rebuild it, or delete restoqr-backend/.data to start from an empty database.)`);
else console.log(`Done in ${Math.round((Date.now() - t0) / 1000)} s: ${r.orders} orders (${r.paidOrders} paid, ${r.live} live right now), ${r.refunds} refunds.`);
console.log(`\n${SAMPLE.name}  (restaurant code: ${SAMPLE.slug})`);
for (const s of SAMPLE_STAFF) console.log(`  ${s.role.padEnd(8)} ${s.name}  ${s.email ? `${s.email} / ${SAMPLE_PASSWORD}` : `PIN ${s.pin}`}${s.approvalPin ? `  (refund approval PIN ${s.approvalPin})` : ''}`);
await disconnectDb();
