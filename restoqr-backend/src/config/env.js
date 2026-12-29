import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/restoqr'),
  CLIENT_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean)),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 chars'),
  // Customer table-session tokens use their own secret so an access/refresh token can never be
  // replayed as a table token (and vice versa).
  JWT_TABLE_SECRET: z.string().min(32, 'JWT_TABLE_SECRET must be at least 32 chars'),
  TABLE_TOKEN_TTL: z.string().default('4h'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
  // A just-rotated refresh token may be retried this long (lost response / dropped connection)
  // without it counting as theft. Reuse after the window revokes the whole token family.
  REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().default(10),
  // How long an authenticated request may rely on a cached "user and restaurant are still active"
  // check. Suspending a restaurant / deactivating a user clears the cache immediately.
  ACCOUNT_CACHE_TTL_MS: z.coerce.number().default(15000),
  BCRYPT_COST: z.coerce.number().default(12),
  // Background jobs (idle-session closer, orphan-image cleanup). Safe to leave on with several instances.
  JOBS_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  // Unsigned-preset name configured in Cloudinary (jpg/png/webp, ≤ 5 MB, max 1600 px). Optional.
  CLOUDINARY_UPLOAD_PRESET: z.string().optional(),
  // 64 hex chars (32 bytes). Encrypts the superadmin's TOTP seed at rest: `openssl rand -hex 32`.
  TOTP_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'TOTP_ENCRYPTION_KEY must be 64 hex characters').optional(),
  // Superadmin must have 2FA before doing anything. Defaults on in production, off elsewhere.
  SUPERADMIN_2FA_REQUIRED: z.enum(['true', 'false']).optional(),
  DEV_SKIP_2FA: z.enum(['true', 'false']).optional(),
  // Error reporting (04 §3). Unset = Sentry is a no-op. The release tag comes from the deploy (git sha / version).
  SENTRY_DSN: z.string().url().optional(),
  SENTRY_RELEASE: z.string().max(200).optional(),
  // Google sign-in through Firebase (D54). The three web values are public by design: GET /auth/google/config hands them to the SPA, so they
  // live only here. Unset FIREBASE_PROJECT_ID = Google sign-in is off. No service-account key is needed (ID tokens are verified against Google's certs).
  FIREBASE_PROJECT_ID: z.string().regex(/^[a-z0-9-]{4,60}$/, 'FIREBASE_PROJECT_ID looks wrong').optional(),
  FIREBASE_API_KEY: z.string().min(10).max(200).optional(),
  FIREBASE_AUTH_DOMAIN: z.string().regex(/^[a-z0-9.-]+$/i, 'FIREBASE_AUTH_DOMAIN is a host name, no https://').optional(),
  FIREBASE_APP_ID: z.string().max(200).optional(),
  // Cloudflare Turnstile (D54): the site key is public (sent to the SPA), the secret never leaves here.
  TURNSTILE_SITE_KEY: z.string().max(200).optional(),
  TURNSTILE_SECRET_KEY: z.string().max(200).optional(),
  // Manual subscription payments (D67). The bKash/Nagad number owners send the monthly fee to (unset = the page says to contact RestoQR and
  // submitting is refused) and the fee in paisa when no site offer runs. Neither is a secret, but the number lives only in .env.
  SUBSCRIPTION_PAY_NUMBER: z.string().regex(/^\+?[0-9]{10,15}$/, 'SUBSCRIPTION_PAY_NUMBER must be digits, optionally starting with +').optional(),
  SUBSCRIPTION_FEE_PAISA: z.string().regex(/^[1-9][0-9]{0,8}$/, 'SUBSCRIPTION_FEE_PAISA must be a positive whole number of paisa').default('199900').transform(Number),
  // Site chat (D79). The key of the Google Gemini API (Generative Language REST, plain fetch) answers a visitor's typed question; it is
  // sent only in the x-goog-api-key header and never returned or logged. Unset = the chat answers nothing by itself and hands over to the team.
  GEMINI_API_KEY: z.string().max(200).optional(),
  GEMINI_MODEL: z.string().max(80).optional(), // default gemini-3.5-flash-lite (src/modules/public/chat.service.js)
  // Alerts to staff phones (D96): Web Push from this server, free. All three set = on, none = off. `npx web-push generate-vapid-keys` makes the pair;
  // the subject is a mailto: or https: address of whoever runs the service and is shown to the browsers' push services.
  VAPID_PUBLIC_KEY: z.string().max(200).optional(),
  VAPID_PRIVATE_KEY: z.string().max(200).optional(),
  VAPID_SUBJECT: z.string().max(200).optional(),
  SEED_SUPERADMIN_EMAIL: z.string().email().optional(),
  SEED_SUPERADMIN_PASSWORD: z.string().min(10).optional(),
});

// Blank values in .env (e.g. `CLOUDINARY_API_KEY=`) mean "unset".
const source = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
const parsed = schema.safeParse(source);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  SUPERADMIN_2FA_REQUIRED: (parsed.data.SUPERADMIN_2FA_REQUIRED ?? (parsed.data.NODE_ENV === 'production' ? 'true' : 'false')) === 'true',
  // Local development only (set by the root `npm run dev`): the superadmin password step does not ask for an authenticator code,
  // because a local API cannot open a secret that the hosted API sealed with its own TOTP_ENCRYPTION_KEY. It only works when
  // NODE_ENV is 'development'; any other value is ignored, and production refuses to start with it set (below).
  DEV_SKIP_2FA: parsed.data.DEV_SKIP_2FA === 'true' && parsed.data.NODE_ENV === 'development',
};
if (parsed.data.DEV_SKIP_2FA === 'true' && parsed.data.NODE_ENV === 'production') {
  console.error('Invalid environment configuration:\n  DEV_SKIP_2FA: must not be set in production (it turns the superadmin second factor off)');
  process.exit(1);
}
if (env.SUPERADMIN_2FA_REQUIRED && !env.TOTP_ENCRYPTION_KEY) {
  console.error('Invalid environment configuration:\n  TOTP_ENCRYPTION_KEY: required when SUPERADMIN_2FA_REQUIRED is on (generate with `openssl rand -hex 32`)');
  process.exit(1);
}
// Without an upload preset a signed upload has no format or size limit (and could be raw or video). Production refuses to start
// with Cloudinary configured but no preset; create one in Cloudinary (jpg/png/webp, max file size, max dimensions) and set its name.
if (env.NODE_ENV === 'production' && env.CLOUDINARY_CLOUD_NAME && !env.CLOUDINARY_UPLOAD_PRESET) {
  console.error('Invalid environment configuration:\n  CLOUDINARY_UPLOAD_PRESET: required in production when Cloudinary is configured (it limits upload formats and size)');
  process.exit(1);
}
if (env.FIREBASE_PROJECT_ID && (!env.FIREBASE_API_KEY || !env.FIREBASE_AUTH_DOMAIN)) {
  console.error('Invalid environment configuration:\n  FIREBASE_API_KEY and FIREBASE_AUTH_DOMAIN: required when FIREBASE_PROJECT_ID is set');
  process.exit(1);
}
if (Boolean(env.TURNSTILE_SITE_KEY) !== Boolean(env.TURNSTILE_SECRET_KEY)) {
  console.error('Invalid environment configuration:\n  TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY: set both or neither');
  process.exit(1);
}
// Open self-registration without a bot check is how fake restaurants pile up: production refuses to start that way.
if (env.NODE_ENV === 'production' && env.FIREBASE_PROJECT_ID && !env.TURNSTILE_SECRET_KEY) {
  console.error('Invalid environment configuration:\n  TURNSTILE_SECRET_KEY: required in production when Google sign-in (FIREBASE_PROJECT_ID) is on');
  process.exit(1);
}
export const isProd = env.NODE_ENV === 'production';
