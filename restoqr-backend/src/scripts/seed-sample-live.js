// Usage: npm run seed:sample:live -- --live             (put the "padmapar" sample restaurant into the REAL database in MONGODB_URI)
//        npm run seed:sample:live -- --live --remove    (delete it again, with everything it owns)
//        npm run seed:sample:live -- --live --photos    (give an existing live sample's dishes their photos; changes nothing else)
// Owner decision (06_Plan D103): the sample restaurant must be testable on the live site. Unlike `seed:sample` this one
// is allowed to write to a hosted database, so it never uses the public sample password or PINs: it makes a fresh random
// password and random PINs on every run and prints them ONCE at the end (nothing is stored in a file). The dish photos are the
// ones in the web app's public/sample-dishes. It replays ~1,000 requests through the app against the hosted database, so it takes minutes.
// The data is invented, but it counts in the platform totals the super admin sees; --remove takes all of it out.
process.env.LOG_LEVEL ??= 'error';
import crypto from 'node:crypto';
const { env } = await import('../config/env.js');
const { connectDb, disconnectDb } = await import('../config/db.js');
const { default: mongoose } = await import('../config/mongoose.js');
const { seedSampleRestaurant, removeSampleRestaurant, addSamplePhotos } = await import('./seedSample.js');
const { SAMPLE, SAMPLE_STAFF } = await import('./sampleData.js');

if (!process.argv.includes('--live')) {
  console.error('This writes to the real database in MONGODB_URI. Add --live to confirm. (For a throw-away local database use `npm run seed:sample`.)');
  process.exit(1);
}
if (env.NODE_ENV === 'production') {
  console.error('Run this from your own computer with NODE_ENV=development (the app code refuses sample data when NODE_ENV=production).');
  process.exit(1);
}

const pins = new Set();
const uniquePin = () => {
  for (;;) {
    const p = String(crypto.randomInt(1000, 10000));
    if (!pins.has(p) && !/^(\d)\1{3}$/.test(p) && !'0123456789'.includes(p) && !'9876543210'.includes(p)) {
      pins.add(p);
      return p;
    }
  }
};
const password = `Pp#${crypto.randomBytes(12).toString('base64url')}9`;
const staff = SAMPLE_STAFF.map((s) => ({ ...s, ...(s.pin && { pin: uniquePin() }), ...(s.approvalPin && { approvalPin: uniquePin() }) }));

await connectDb();
console.log(`Database: ${mongoose.connection.host} / ${mongoose.connection.name}`);

if (process.argv.includes('--photos')) {
  const n = await addSamplePhotos();
  console.log(n === null ? `"${SAMPLE.slug}" does not exist there.` : `Gave ${n} dishes of "${SAMPLE.slug}" their photo (dishes that already had one were left alone).`);
  await disconnectDb();
  process.exit(0);
}

if (process.argv.includes('--remove')) {
  const n = await removeSampleRestaurant();
  console.log(n ? `Removed "${SAMPLE.slug}" and everything it owned.` : `"${SAMPLE.slug}" does not exist there.`);
  await disconnectDb();
  process.exit(0);
}

const t0 = Date.now();
const r = await seedSampleRestaurant({ live: true, password, staff, log: (m) => console.log(m) });
if (!r.created) console.log(`"${SAMPLE.slug}" already exists there: nothing changed (its old logins stay as they were). Remove it first with --remove if you want a fresh one with new logins.`);
else {
  console.log(`Done in ${Math.round((Date.now() - t0) / 1000)} s: ${r.orders} orders (${r.paidOrders} paid, ${r.live} live right now), ${r.refunds} refunds.`);
  console.log(`\n${SAMPLE.name}  (restaurant code: ${SAMPLE.slug})  -- shown once, not saved anywhere`);
  for (const s of staff) console.log(`  ${s.role.padEnd(8)} ${s.name}  ${s.email ? `${s.email} / ${password}` : `PIN ${s.pin}`}${s.approvalPin ? `  (refund approval PIN ${s.approvalPin})` : ''}`);
}
await disconnectDb();
