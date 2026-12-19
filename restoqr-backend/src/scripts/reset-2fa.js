// Break-glass: `npm run super:reset-2fa -- someone@example.com` turns a superadmin's two-factor off so they can re-enrol.
import { connectDb, disconnectDb } from '../config/db.js';
import { resetTwoFactor } from '../modules/auth/twoFactor.service.js';

const email = process.argv[2];
if (!email) {
  console.error('usage: npm run super:reset-2fa -- <superadmin email>');
  process.exit(1);
}
try {
  await connectDb();
  await resetTwoFactor(email);
  console.log(`Two-factor reset for ${email}. They must enrol again at next sign-in.`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
